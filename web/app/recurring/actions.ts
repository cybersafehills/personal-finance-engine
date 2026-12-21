"use server";

import { revalidatePath } from "next/cache";
import { getActiveWorkspaceId } from "../../lib/queries";
import { supabaseSession } from "../../lib/supabase-session-server";
import { isSupportedCurrency } from "../../lib/money";
import { isRecurringPaymentsEnabled } from "../../lib/recurring/gate";
import { kigaliToday, loadTransactionSource } from "../../lib/recurring/data";
import {
  type RecurringFormInput,
  scheduleChanged,
  startingDueDate,
  validateRecurringInput,
} from "../../lib/recurring/recurring-display";
import { addDays, type Cadence, firstDueOnOrAfter, isIsoDate } from "../../shared/recurrence";

// Recurring payments: a reminder plus a schedule. NON-CUSTODIAL - nothing
// here moves money; "Paid" only records that the person paid it themselves.
// Every action re-checks the user, the active Space and the flag, and every
// write is scoped to the active Space; RLS (member or above) is the
// authorization boundary. Errors are logged by code and message only - never
// error.details, which can carry the row and its amount.

export type RecurringActionResult = { ok: true } | { ok: false; error: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const UNAVAILABLE = "Recurring payments aren't available for your account.";
const NOT_FOUND = "That recurring payment couldn't be found.";
const NO_PERMISSION = "You don't have permission to change this Space's recurring payments.";

type Session = Awaited<ReturnType<typeof supabaseSession>>;
type Ctx = { supabase: Session; userId: string; workspaceId: string; today: string };

async function context(): Promise<Ctx | null> {
  const supabase = await supabaseSession();
  const { data: { user } } = await supabase.auth.getUser();
  const workspaceId = await getActiveWorkspaceId();
  if (!user || !workspaceId || !isRecurringPaymentsEnabled(workspaceId)) return null;
  return { supabase, userId: user.id, workspaceId, today: kigaliToday() };
}

function failed(where: string, error: { code?: string; message: string }, fallback: string): RecurringActionResult {
  console.error(`${where} failed:`, error.code ?? "", error.message);
  if (error.code === "42501" || /row-level security|permission denied/i.test(error.message)) {
    return { ok: false, error: NO_PERMISSION };
  }
  return { ok: false, error: fallback };
}

/** The currency an amount is typed in: the wallet's when one is chosen. */
async function resolveWallet(
  ctx: Ctx,
  input: RecurringFormInput,
  /** The wallet already saved on the payment: kept even if since archived. */
  keepId?: string | null,
): Promise<{ ok: true; accountId: string | null; currency: string } | { ok: false; error: string }> {
  if (input.accountId === "") {
    const currency = input.currency.trim().toUpperCase();
    if (!isSupportedCurrency(currency)) return { ok: false, error: "Choose a currency." };
    return { ok: true, accountId: null, currency };
  }
  if (!UUID.test(input.accountId)) return { ok: false, error: "That wallet couldn't be found." };
  let query = ctx.supabase
    .from("accounts")
    .select("currency")
    .eq("id", input.accountId)
    .eq("workspace_id", ctx.workspaceId);
  if (input.accountId !== keepId) query = query.is("archived_at", null);
  const { data, error } = await query.maybeSingle();
  if (error || !data) return { ok: false, error: "That wallet couldn't be found." };
  return { ok: true, accountId: input.accountId, currency: String(data.currency).trim() };
}

function revalidate() {
  revalidatePath("/recurring");
}

export async function createRecurringAction(
  input: RecurringFormInput,
  sourceTransactionId?: string | null,
): Promise<RecurringActionResult> {
  const ctx = await context();
  if (!ctx) return { ok: false, error: UNAVAILABLE };

  const wallet = await resolveWallet(ctx, input);
  if (!wallet.ok) return wallet;
  const valid = validateRecurringInput(input, wallet.currency);
  if (!valid.ok) return valid;
  const v = valid.value;

  // Made from a transaction: it must be in this Space, and it already
  // covered its own day, so the first reminder comes after it.
  let source: "manual" | "transaction" = "manual";
  let sourceId: string | null = null;
  let notBefore: string | null = null;
  let counterparty: string | null = null;
  let category: string | null = null;
  if (sourceTransactionId) {
    if (!UUID.test(sourceTransactionId)) return { ok: false, error: "That transaction couldn't be found." };
    const txn = await loadTransactionSource(ctx.supabase, ctx.workspaceId, sourceTransactionId);
    if (!txn) return { ok: false, error: "That transaction couldn't be found." };
    source = "transaction";
    sourceId = txn.id;
    notBefore = addDays(txn.date, 1);
    counterparty = txn.counterpartyName?.trim().slice(0, 120) || null;
    category = txn.category?.trim().slice(0, 80) || null;
  }

  const schedule = { anchorDate: v.anchorDate, cadence: v.cadence, intervalCount: v.intervalCount };
  const nextDue = startingDueDate(schedule, ctx.today, notBefore);
  if (v.endsOn && nextDue > v.endsOn) {
    return { ok: false, error: "That end date is before the next one is due. Choose a later end date, or none." };
  }

  const { error } = await ctx.supabase.from("recurring_payments").insert({
    workspace_id: ctx.workspaceId,
    account_id: wallet.accountId,
    name: v.name,
    direction: v.direction,
    amount_minor: v.amountMinor.toString(),
    currency: v.currency,
    amount_varies: v.amountVaries,
    counterparty_name: counterparty,
    category,
    cadence: v.cadence,
    interval_count: v.intervalCount,
    anchor_date: v.anchorDate,
    next_due_date: nextDue,
    ends_on: v.endsOn,
    reminder_days_before: v.reminderDaysBefore,
    status: "active",
    source,
    source_transaction_id: sourceId,
    note: v.note,
    created_by: ctx.userId,
  });
  if (error) return failed("createRecurringAction", error, "Couldn't save it. Try again.");

  revalidate();
  return { ok: true };
}

type StoredRow = {
  id: string;
  status: "active" | "paused" | "ended";
  cadence: Cadence;
  interval_count: number;
  anchor_date: string;
  next_due_date: string;
  ends_on: string | null;
  account_id: string | null;
  last_settled_on: string | null;
};

async function loadStored(ctx: Ctx, id: string): Promise<StoredRow | null> {
  if (!UUID.test(id)) return null;
  const { data, error } = await ctx.supabase
    .from("recurring_payments")
    .select("id, status, cadence, interval_count, anchor_date, next_due_date, ends_on, account_id, last_settled_on")
    .eq("id", id)
    .eq("workspace_id", ctx.workspaceId)
    .maybeSingle();
  if (error) {
    console.error("loadStored failed:", error.code, error.message);
    return null;
  }
  return data ? { ...(data as StoredRow), interval_count: Number(data.interval_count) } : null;
}

export async function updateRecurringAction(
  id: string,
  input: RecurringFormInput,
): Promise<RecurringActionResult> {
  const ctx = await context();
  if (!ctx) return { ok: false, error: UNAVAILABLE };
  const stored = await loadStored(ctx, id);
  if (!stored) return { ok: false, error: NOT_FOUND };

  const wallet = await resolveWallet(ctx, input, stored.account_id);
  if (!wallet.ok) return wallet;
  const valid = validateRecurringInput(input, wallet.currency);
  if (!valid.ok) return valid;
  const v = valid.value;

  const schedule = { anchorDate: v.anchorDate, cadence: v.cadence, intervalCount: v.intervalCount };
  // Only a changed schedule moves the due date: otherwise an overdue payment
  // would quietly jump forward just because its name was edited.
  let nextDue = scheduleChanged(schedule, {
      anchorDate: stored.anchor_date,
      cadence: stored.cadence,
      intervalCount: stored.interval_count,
    })
    ? startingDueDate(schedule, ctx.today, stored.last_settled_on ? addDays(stored.last_settled_on, 1) : null)
    : stored.next_due_date;
  let status = stored.status;

  if (status === "ended") {
    // An ended payment whose end date moved later starts again, from today.
    if (!v.endsOn || v.endsOn >= nextDue) {
      if (nextDue < ctx.today) nextDue = firstDueOnOrAfter(schedule, ctx.today);
      if (!v.endsOn || v.endsOn >= nextDue) status = "active";
    }
  } else if (v.endsOn && nextDue > v.endsOn) {
    return { ok: false, error: "That end date is before the next one is due. Choose a later end date, or none." };
  }

  const { data, error } = await ctx.supabase
    .from("recurring_payments")
    .update({
      account_id: wallet.accountId,
      name: v.name,
      direction: v.direction,
      amount_minor: v.amountMinor.toString(),
      currency: v.currency,
      amount_varies: v.amountVaries,
      cadence: v.cadence,
      interval_count: v.intervalCount,
      anchor_date: v.anchorDate,
      next_due_date: nextDue,
      ends_on: v.endsOn,
      reminder_days_before: v.reminderDaysBefore,
      status,
      note: v.note,
    })
    .eq("id", stored.id)
    .eq("workspace_id", ctx.workspaceId)
    .select("id");
  if (error) return failed("updateRecurringAction", error, "Couldn't save your changes. Try again.");
  if (!data || data.length === 0) return { ok: false, error: NO_PERMISSION };

  revalidate();
  return { ok: true };
}

export async function deleteRecurringAction(id: string): Promise<RecurringActionResult> {
  const ctx = await context();
  if (!ctx) return { ok: false, error: UNAVAILABLE };
  if (!UUID.test(id)) return { ok: false, error: NOT_FOUND };
  const { data, error } = await ctx.supabase
    .from("recurring_payments")
    .delete()
    .eq("id", id)
    .eq("workspace_id", ctx.workspaceId)
    .select("id");
  if (error) return failed("deleteRecurringAction", error, "Couldn't delete it. Try again.");
  if (!data || data.length === 0) return { ok: false, error: NOT_FOUND };
  revalidate();
  return { ok: true };
}

/**
 * Pause stops reminders; Resume starts them again. A payment resumed after
 * its due date has passed picks up at the next date on or after today, so a
 * long pause doesn't come back as "90 days late".
 */
export async function setRecurringPausedAction(id: string, paused: boolean): Promise<RecurringActionResult> {
  const ctx = await context();
  if (!ctx) return { ok: false, error: UNAVAILABLE };
  const stored = await loadStored(ctx, id);
  if (!stored) return { ok: false, error: NOT_FOUND };

  let patch: { status: "active" | "paused"; next_due_date?: string };
  if (paused) {
    if (stored.status !== "active") return { ok: true };
    patch = { status: "paused" };
  } else {
    if (stored.status !== "paused") return { ok: true };
    let nextDue = stored.next_due_date;
    if (nextDue < ctx.today) {
      nextDue = firstDueOnOrAfter(
        { anchorDate: stored.anchor_date, cadence: stored.cadence, intervalCount: stored.interval_count },
        ctx.today,
      );
    }
    if (stored.ends_on && nextDue > stored.ends_on) {
      return { ok: false, error: "Its end date has passed. Edit the end date to start it again." };
    }
    patch = { status: "active", next_due_date: nextDue };
  }

  const { data, error } = await ctx.supabase
    .from("recurring_payments")
    .update(patch)
    .eq("id", stored.id)
    .eq("workspace_id", ctx.workspaceId)
    .select("id");
  if (error) return failed("setRecurringPausedAction", error, "Couldn't change it. Try again.");
  if (!data || data.length === 0) return { ok: false, error: NO_PERMISSION };
  revalidate();
  return { ok: true };
}

/**
 * "Paid" or "Skip this one" for the due date the person was looking at. The
 * database function is idempotent: a double tap, or another phone that got
 * there first, finds the payment already moved on and changes nothing.
 */
export async function settleRecurringAction(
  id: string,
  dueDate: string,
  action: "paid" | "skipped",
): Promise<RecurringActionResult> {
  const ctx = await context();
  if (!ctx) return { ok: false, error: UNAVAILABLE };
  if (action !== "paid" && action !== "skipped") return { ok: false, error: "Choose Paid or Skip this one." };
  if (!isIsoDate(dueDate)) return { ok: false, error: NOT_FOUND };
  const stored = await loadStored(ctx, id);
  if (!stored) return { ok: false, error: NOT_FOUND };

  const { error } = await ctx.supabase.rpc("advance_recurring_payment", {
    p_id: stored.id,
    p_from: dueDate,
    p_action: action,
  });
  if (error) {
    if (/recurring_payment_not_found/.test(error.message)) return { ok: false, error: NO_PERMISSION };
    return failed("settleRecurringAction", error, "Couldn't save that. Try again.");
  }
  revalidate();
  return { ok: true };
}

/**
 * "That wasn't it": a payment that arrived was taken as this one, wrongly. The
 * due date it settled is due again. Changes nothing when the last settle was a
 * person's own Paid or Skip.
 */
export async function undoRecurringMatchAction(id: string): Promise<RecurringActionResult> {
  const ctx = await context();
  if (!ctx) return { ok: false, error: UNAVAILABLE };
  const stored = await loadStored(ctx, id);
  if (!stored) return { ok: false, error: NOT_FOUND };
  const { error } = await ctx.supabase.rpc("undo_recurring_match", { p_id: stored.id });
  if (error) {
    if (/recurring_payment_not_found/.test(error.message)) return { ok: false, error: NO_PERMISSION };
    return failed("undoRecurringMatchAction", error, "Couldn't undo that. Try again.");
  }
  revalidate();
  return { ok: true };
}

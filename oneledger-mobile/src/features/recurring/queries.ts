import { supabase } from "@/api/supabase";
import { payAgainTarget } from "@/features/pay/target";
import { selectedWorkspaceId } from "@/features/spaces/selected-space";
import { kigaliDateKey } from "@/lib/kigali-time";
import { addDays, firstDueOnOrAfter, startingDueDate, type Cadence } from "../../../../web/shared/recurrence";

import type { RecurringValues } from "./form";

// Recurring payments (supabase/migrations/20270320000000_recurring_payments.sql),
// read and written under the signed-in person's RLS like goals and budgets.
// The app never pays: these rows are a schedule and a reminder.

export type RecurringPayment = {
  id: string;
  name: string;
  direction: "out" | "in";
  amountMinor: number;
  amountVaries: boolean;
  currency: string;
  accountId: string | null;
  accountName: string | null;
  counterpartyName: string | null;
  cadence: Cadence;
  intervalCount: number;
  anchorDate: string;
  nextDueDate: string;
  endsOn: string | null;
  reminderDaysBefore: number | null;
  status: "active" | "paused" | "ended";
  lastSettledOn: string | null;
  lastSettledAction: "paid" | "skipped" | null;
  /** The last due date was settled by a payment that arrived (it can be undone). */
  settledByMatch: boolean;
  note: string | null;
  /**
   * The transaction it was made from, kept only when that payee can be paid again
   * (a send-money or merchant payment with a usable number or code): "Pay now" then
   * pays them again. Otherwise null, and "Pay now" opens the blank pay form.
   */
  sourceTransactionId: string | null;
};

const COLUMNS =
  "id, name, direction, amount_minor, amount_varies, currency, account_id, counterparty_name, cadence, interval_count, anchor_date, next_due_date, ends_on, reminder_days_before, status, last_settled_on, last_settled_action, last_settled_by, note, source_transaction_id, accounts(name)";

type Row = {
  id: string; name: string; direction: "out" | "in"; amount_minor: number | string; amount_varies: boolean;
  currency: string; account_id: string | null; counterparty_name: string | null; cadence: Cadence;
  interval_count: number; anchor_date: string; next_due_date: string; ends_on: string | null;
  reminder_days_before: number | null; status: RecurringPayment["status"]; last_settled_on: string | null;
  last_settled_action: RecurringPayment["lastSettledAction"]; last_settled_by?: "person" | "match" | null; note: string | null; source_transaction_id?: string | null;
  accounts?: { name: string } | { name: string }[] | null;
};

function fromRow(r: Row): RecurringPayment {
  const account = Array.isArray(r.accounts) ? r.accounts[0] : r.accounts;
  return {
    id: r.id, name: r.name, direction: r.direction, amountMinor: Number(r.amount_minor), amountVaries: r.amount_varies,
    currency: r.currency, accountId: r.account_id, accountName: account?.name ?? null, counterpartyName: r.counterparty_name,
    cadence: r.cadence, intervalCount: r.interval_count, anchorDate: r.anchor_date, nextDueDate: r.next_due_date,
    endsOn: r.ends_on, reminderDaysBefore: r.reminder_days_before, status: r.status, lastSettledOn: r.last_settled_on,
    lastSettledAction: r.last_settled_action, settledByMatch: r.last_settled_by === "match" && r.last_settled_on !== null, note: r.note, sourceTransactionId: r.source_transaction_id ?? null,
  };
}

const STATUS_ORDER = { active: 0, paused: 1, ended: 2 } as const;

/** Active ones soonest first, then paused, then ended. */
export function sortRecurring(list: RecurringPayment[]): RecurringPayment[] {
  return [...list].sort((a, b) =>
    STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || a.nextDueDate.localeCompare(b.nextDueDate) || a.name.localeCompare(b.name));
}

function client() {
  if (!supabase) throw new Error("This build isn't connected to OneLedger yet.");
  return supabase;
}

export async function listRecurring(): Promise<RecurringPayment[]> {
  const { data, error } = await client()
    .from("recurring_payments").select(COLUMNS)
    .eq("workspace_id", selectedWorkspaceId())
    .order("next_due_date", { ascending: true })
    .limit(200);
  if (error) throw new Error("Couldn't load your recurring payments.");
  const list = ((data ?? []) as unknown as Row[]).map(fromRow);
  const payable = await payableSources(list);
  return sortRecurring(list.map((p) => (p.sourceTransactionId && !payable.has(p.sourceTransactionId) ? { ...p, sourceTransactionId: null } : p)));
}

/**
 * Which source transactions name a payee that can be paid again. A failed read
 * only loses "pay that payee again" (Pay now opens the blank pay form instead).
 */
async function payableSources(list: RecurringPayment[]): Promise<Set<string>> {
  const ids = [...new Set(list.filter((p) => p.status === "active" && p.direction === "out")
    .map((p) => p.sourceTransactionId).filter((id): id is string => !!id))];
  if (ids.length === 0) return new Set();
  const { data, error } = await client()
    .from("transactions").select("id, transaction_type, counterparty_reference, counterparty_name")
    .eq("workspace_id", selectedWorkspaceId()).in("id", ids);
  if (error) return new Set();
  return new Set(((data ?? []) as { id: string; transaction_type: string; counterparty_reference: string | null; counterparty_name: string | null }[])
    .filter((t) => payAgainTarget(t) !== null).map((t) => t.id));
}

export async function getRecurring(id: string): Promise<RecurringPayment | null> {
  const { data, error } = await client()
    .from("recurring_payments").select(COLUMNS)
    .eq("workspace_id", selectedWorkspaceId()).eq("id", id).maybeSingle();
  if (error) throw new Error("Couldn't load this recurring payment.");
  return data ? fromRow(data as unknown as Row) : null;
}

export type TransactionPrefill = {
  transactionId: string;
  name: string;
  direction: "out" | "in";
  amountMinor: number;
  currency: string;
  accountId: string | null;
  counterpartyName: string | null;
  category: string | null;
  /** The Kigali date it happened: the schedule's first date. */
  date: string;
};

/** "Make this repeat": what a transaction already says about the payment. Null when it can't repeat. */
export async function prefillFromTransaction(id: string): Promise<TransactionPrefill | null> {
  const { data, error } = await client()
    .from("transactions")
    .select("id, direction, currency, amount_rwf, counterparty_name, category, account_id, occurred_at")
    .eq("workspace_id", selectedWorkspaceId()).eq("id", id).maybeSingle();
  if (error || !data) return null;
  const t = data as { id: string; direction: string; currency: string; amount_rwf: number; counterparty_name: string | null;
    category: string | null; account_id: string | null; occurred_at: string };
  if (t.direction !== "in" && t.direction !== "out") return null;
  const amount = Math.abs(Number(t.amount_rwf));
  if (!Number.isSafeInteger(amount) || amount <= 0) return null;
  return {
    transactionId: t.id,
    name: (t.counterparty_name ?? t.category ?? "").slice(0, 80),
    direction: t.direction,
    amountMinor: amount,
    currency: t.currency,
    accountId: t.account_id,
    counterpartyName: t.counterparty_name,
    category: t.category,
    date: kigaliDateKey(t.occurred_at),
  };
}

export async function createRecurring(
  values: RecurringValues,
  userId: string,
  from: TransactionPrefill | null,
): Promise<string> {
  const { data, error } = await client()
    .from("recurring_payments")
    .insert({
      ...values,
      workspace_id: selectedWorkspaceId(),
      created_by: userId,
      source: from ? "transaction" : "manual",
      source_transaction_id: from?.transactionId ?? null,
      counterparty_name: from?.counterpartyName ?? null,
      category: from?.category ?? null,
    })
    .select("id").single();
  if (error || !data) throw new Error("Couldn't save it. Check your connection and try again.");
  return (data as { id: string }).id;
}

/**
 * Saves an edit, following the same rules as the web (web/app/recurring/actions.ts):
 * the next due date only moves when the schedule itself changed (renaming never
 * moves it), and then never back onto a date already marked Paid or skipped. An
 * ended payment whose end date moved later starts again.
 */
export async function updateRecurring(existing: RecurringPayment, values: RecurringValues, today: string): Promise<void> {
  const changed = values.anchor_date !== existing.anchorDate || values.cadence !== existing.cadence
    || values.interval_count !== existing.intervalCount;
  const schedule = { anchorDate: values.anchor_date, cadence: values.cadence, intervalCount: values.interval_count };
  let next = changed
    ? startingDueDate(schedule, today, existing.lastSettledOn ? addDays(existing.lastSettledOn, 1) : null)
    : existing.nextDueDate;
  let status = existing.status;
  if (status === "ended") {
    if (!values.ends_on || values.ends_on >= next) {
      if (next < today) next = firstDueOnOrAfter(schedule, today);
      if (!values.ends_on || values.ends_on >= next) status = "active";
    }
  } else if (values.ends_on && next > values.ends_on) {
    throw new Error("That end date is before the next one is due. Choose a later end date, or none.");
  }
  const { error } = await client().from("recurring_payments").update({ ...values, next_due_date: next, status })
    .eq("workspace_id", selectedWorkspaceId()).eq("id", existing.id);
  if (error) throw new Error("Couldn't save your changes. Check your connection and try again.");
}

export async function pauseRecurring(p: RecurringPayment): Promise<void> {
  if (p.status !== "active") return;
  const { error } = await client().from("recurring_payments").update({ status: "paused" })
    .eq("workspace_id", selectedWorkspaceId()).eq("id", p.id).eq("status", "active");
  if (error) throw new Error("Couldn't pause it. Check your connection and try again.");
}

/** Starts it again; a due date that passed while paused moves to the next one from today. */
export async function resumeRecurring(p: RecurringPayment, today: string): Promise<void> {
  if (p.status !== "paused") return;
  const next = p.nextDueDate < today
    ? firstDueOnOrAfter({ anchorDate: p.anchorDate, cadence: p.cadence, intervalCount: p.intervalCount }, today)
    : p.nextDueDate;
  if (p.endsOn && next > p.endsOn) throw new Error("Its end date has passed. Edit the end date to start it again.");
  const { error } = await client().from("recurring_payments").update({ status: "active", next_due_date: next })
    .eq("workspace_id", selectedWorkspaceId()).eq("id", p.id).eq("status", "paused");
  if (error) throw new Error("Couldn't resume it. Check your connection and try again.");
}

export async function deleteRecurring(id: string): Promise<void> {
  const { error } = await client().from("recurring_payments").delete()
    .eq("workspace_id", selectedWorkspaceId()).eq("id", id);
  if (error) throw new Error("Couldn't delete it. Check your connection and try again.");
}

/** "Paid" / "Skip this one" for the due date the person was looking at; safe to tap twice. */
export async function settleRecurring(id: string, dueDate: string, action: "paid" | "skipped"): Promise<string> {
  const { data, error } = await client().rpc("advance_recurring_payment", { p_id: id, p_from: dueDate, p_action: action });
  if (error) throw new Error("Couldn't update it. Check your connection and try again.");
  return data as string;
}

/** "That wasn't it": an arriving payment was wrongly taken as this one; its due date is due again. */
export async function undoRecurringMatch(id: string): Promise<void> {
  const { error } = await client().rpc("undo_recurring_match", { p_id: id });
  if (error) throw new Error("Couldn't undo that. Check your connection and try again.");
}

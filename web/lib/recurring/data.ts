import "server-only";
import { payAgainTarget } from "../home/quick-contacts";
import { kigaliDateKey } from "../kigali-time";
import type { supabaseSession } from "../supabase-session-server";
import { type PrefillTransaction, type RecurringRow, sortRecurring } from "./recurring-display";

// Reads for the Recurring payments page. Through the SESSION client: RLS on
// recurring_payments / accounts / transactions is the authorization boundary;
// the workspace filter only narrows to the active Space.

type Session = Awaited<ReturnType<typeof supabaseSession>>;

export type RecurringWallet = { id: string; name: string; currency: string };

type DbRow = {
  id: string;
  name: string;
  direction: "out" | "in";
  amount_minor: string;
  currency: string;
  amount_varies: boolean;
  counterparty_name: string | null;
  category: string | null;
  cadence: RecurringRow["cadence"];
  interval_count: number;
  anchor_date: string;
  next_due_date: string;
  ends_on: string | null;
  reminder_days_before: number | null;
  status: RecurringRow["status"];
  account_id: string | null;
  note: string | null;
  last_settled_on: string | null;
  last_settled_by: "person" | "match" | null;
  source_transaction_id: string | null;
};

// amount_minor is cast to text so a bigint never passes through a JS number.
const COLUMNS =
  "id, name, direction, amount_minor::text, currency, amount_varies, counterparty_name, category, cadence, interval_count, anchor_date, next_due_date, ends_on, reminder_days_before, status, account_id, note, last_settled_on, last_settled_by, source_transaction_id";

type PayFrom = NonNullable<RecurringRow["payFrom"]>;

function toRow(r: DbRow, payable: ReadonlyMap<string, PayFrom["type"]>): RecurringRow {
  return {
    id: r.id,
    name: r.name,
    direction: r.direction,
    amountMinor: String(r.amount_minor),
    currency: r.currency.trim(),
    amountVaries: r.amount_varies,
    counterpartyName: r.counterparty_name,
    category: r.category,
    cadence: r.cadence,
    intervalCount: Number(r.interval_count),
    anchorDate: r.anchor_date,
    nextDueDate: r.next_due_date,
    endsOn: r.ends_on,
    reminderDaysBefore: r.reminder_days_before === null ? null : Number(r.reminder_days_before),
    status: r.status,
    accountId: r.account_id,
    note: r.note,
    lastSettledOn: r.last_settled_on,
    settledByMatch: r.last_settled_by === "match" && r.last_settled_on !== null,
    payFrom: r.source_transaction_id && payable.has(r.source_transaction_id)
      ? { transactionId: r.source_transaction_id, type: payable.get(r.source_transaction_id)! }
      : null,
  };
}

/**
 * Which source transactions name a payee that can be paid again, and how. A
 * failed read only loses "pay that payee again" (Pay now falls back to the
 * blank pay form); it never fails the page.
 */
async function payableSources(
  supabase: Session,
  workspaceId: string,
  ids: string[],
): Promise<Map<string, PayFrom["type"]>> {
  const out = new Map<string, PayFrom["type"]>();
  if (ids.length === 0) return out;
  const { data, error } = await supabase
    .from("transactions")
    .select("id, transaction_type, counterparty_reference, counterparty_name")
    .eq("workspace_id", workspaceId)
    .in("id", ids);
  if (error) {
    console.error("recurring: source transactions unreadable", error.code);
    return out;
  }
  for (const t of (data ?? []) as {
    id: string;
    transaction_type: string;
    counterparty_reference: string | null;
    counterparty_name: string | null;
  }[]) {
    const target = payAgainTarget(t);
    if (target) out.set(t.id, target.type);
  }
  return out;
}

/** The Space's recurring payments (sorted) and its live wallets. Throws on a query error. */
export async function loadRecurring(
  supabase: Session,
  workspaceId: string,
): Promise<{ payments: RecurringRow[]; wallets: RecurringWallet[] }> {
  const [payments, accounts] = await Promise.all([
    supabase.from("recurring_payments").select(COLUMNS).eq("workspace_id", workspaceId),
    supabase
      .from("accounts")
      .select("id, name, currency")
      .eq("workspace_id", workspaceId)
      .is("archived_at", null)
      .order("is_primary", { ascending: false })
      .order("name"),
  ]);
  if (payments.error) throw new Error(`recurring_payments: ${payments.error.message}`);
  if (accounts.error) throw new Error(`accounts: ${accounts.error.message}`);
  const rows = (payments.data ?? []) as unknown as DbRow[];
  const sourceIds = [...new Set(rows.filter((r) => r.status === "active" && r.direction === "out")
    .map((r) => r.source_transaction_id).filter((id): id is string => !!id))];
  const payable = await payableSources(supabase, workspaceId, sourceIds);
  return {
    payments: sortRecurring(rows.map((r) => toRow(r, payable))),
    wallets: ((accounts.data ?? []) as { id: string; name: string; currency: string }[]).map((a) => ({
      id: a.id,
      name: a.name,
      currency: a.currency.trim(),
    })),
  };
}

export type TransactionSource = PrefillTransaction & { id: string; category: string | null };

/**
 * One transaction of the ACTIVE Space, for "Make this repeat". Null when it
 * is not there (or not readable) - the caller then just opens a blank form.
 * `liveWalletIds` keeps an archived wallet out of the prefill.
 */
export async function loadTransactionSource(
  supabase: Session,
  workspaceId: string,
  transactionId: string,
  liveWalletIds?: ReadonlySet<string>,
): Promise<TransactionSource | null> {
  const { data, error } = await supabase
    .from("transactions")
    .select("id, counterparty_name, amount_rwf::text, currency, direction, category, account_id, occurred_at")
    .eq("id", transactionId)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (error) {
    console.error("loadTransactionSource failed:", error.code, error.message);
    return null;
  }
  if (!data) return null;
  const t = data as unknown as {
    id: string;
    counterparty_name: string | null;
    amount_rwf: string | null;
    currency: string | null;
    direction: string;
    category: string | null;
    account_id: string | null;
    occurred_at: string;
  };
  let date: string;
  try {
    date = kigaliDateKey(t.occurred_at);
  } catch {
    return null;
  }
  const amount = (t.amount_rwf ?? "0").replace(/^-/, "").replace(/\..*$/, "");
  return {
    id: t.id,
    counterpartyName: t.counterparty_name,
    amountMinor: /^\d+$/.test(amount) ? amount : "0",
    currency: (t.currency ?? "RWF").trim(),
    direction: t.direction,
    category: t.category,
    date,
    accountId: t.account_id && (!liveWalletIds || liveWalletIds.has(t.account_id)) ? t.account_id : null,
  };
}

/** Kigali's calendar day right now: every "today" in this feature. */
export function kigaliToday(): string {
  return kigaliDateKey(new Date().toISOString());
}

import Link from "next/link";
import { notFound } from "next/navigation";
import { EmptyState } from "../../components/EmptyState";
import { PageHeader } from "../../components/PageHeader";
import { InsightAmount } from "../../components/insights/InsightAmount";
import { AddRecurringPayment } from "../../components/recurring/AddRecurringPayment";
import { RecurringPaymentCard } from "../../components/recurring/RecurringPaymentCard";
import { formatMoney } from "../../lib/insights/insights-facts";
import { getActiveWorkspaceId } from "../../lib/queries";
import { kigaliToday, loadRecurring, loadTransactionSource, type RecurringWallet } from "../../lib/recurring/data";
import { isAssistedPayEnabled } from "../../lib/pay/gate";
import { isRecurringPaymentsEnabled } from "../../lib/recurring/gate";
import {
  blankForm,
  formFromTransaction,
  monthlyTotals,
  type RecurringFormInput,
  type RecurringRow,
  shortDate,
} from "../../lib/recurring/recurring-display";
import { supabaseSession } from "../../lib/supabase-session-server";
import { addDays } from "../../shared/recurrence";

export const dynamic = "force-dynamic";

const card = "rounded-card border border-border-subtle bg-surface p-4";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SUBTITLE =
  "Rent, fees, subscriptions and salary that come round again. OneLedger reminds you; it never pays for you.";

function first(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

export default async function RecurringPage({ searchParams }: PageProps<"/recurring">) {
  const workspaceId = await getActiveWorkspaceId();
  if (!workspaceId || !isRecurringPaymentsEnabled(workspaceId)) notFound();

  const supabase = await supabaseSession();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) notFound();

  const today = kigaliToday();
  const canPay = isAssistedPayEnabled(workspaceId);
  const params = await searchParams;
  const wantsNew = first(params.new) === "1";
  const fromId = first(params.from);

  let payments: RecurringRow[];
  let wallets: RecurringWallet[];
  try {
    ({ payments, wallets } = await loadRecurring(supabase, workspaceId));
  } catch (e) {
    console.error("recurring page failed:", e instanceof Error ? e.message : "unknown error");
    return (
      <div>
        <PageHeader title="Recurring payments" />
        <div role="alert" className={`${card} text-sm text-text-secondary`}>
          <p className="font-medium text-text-primary">We couldn’t load your recurring payments.</p>
          <p className="mt-1">
            <Link href="/recurring" className="font-medium text-accent hover:underline">Try again</Link>
          </p>
        </div>
      </div>
    );
  }

  // "Make this repeat" from a transaction: prefilled, still the person's to change.
  let initial: RecurringFormInput = blankForm(today);
  let sourceTransactionId: string | null = null;
  let notBefore: string | null = null;
  let fromLabel: string | null = null;
  if (wantsNew && fromId) {
    const txn = UUID.test(fromId) && await loadTransactionSource(
      supabase,
      workspaceId,
      fromId,
      new Set(wallets.map((w) => w.id)),
    );
    if (txn) {
      initial = formFromTransaction(txn, today);
      sourceTransactionId = txn.id;
      notBefore = addDays(txn.date, 1);
      const who = txn.counterpartyName?.trim();
      fromLabel = `Made from ${txn.direction === "in" ? "money you received" : "your payment"}${
        who ? ` ${txn.direction === "in" ? "from" : "to"} ${who}` : ""
      } on ${shortDate(txn.date, today)}. Check the details, then save.`;
    } else {
      fromLabel = "We couldn’t find that transaction in this Space, so start from a blank one.";
    }
  }

  const walletName = new Map(wallets.map((w) => [w.id, w.name]));
  const active = payments.filter((p) => p.status === "active");
  const paused = payments.filter((p) => p.status === "paused");
  const ended = payments.filter((p) => p.status === "ended");
  const totals = monthlyTotals(payments);
  const overdueCount = active.filter((p) => p.nextDueDate < today).length;

  const add = (
    <AddRecurringPayment
      key={sourceTransactionId ?? (wantsNew ? "new" : "closed")}
      defaultOpen={wantsNew}
      initial={initial}
      wallets={wallets}
      today={today}
      sourceTransactionId={sourceTransactionId}
      notBefore={notBefore}
      fromLabel={fromLabel}
    />
  );

  const list = (title: string, rows: RecurringRow[], hint?: string) =>
    rows.length > 0 && (
      <section aria-label={title} className="flex flex-col gap-3">
        <div>
          <h2 className="text-sm font-semibold text-text-primary">{title}</h2>
          {hint && <p className="text-xs text-text-muted">{hint}</p>}
        </div>
        {rows.map((r) => (
          <RecurringPaymentCard
            key={r.id}
            row={r}
            wallets={wallets}
            walletName={r.accountId ? walletName.get(r.accountId) ?? null : null}
            today={today}
            canPay={canPay}
          />
        ))}
      </section>
    );

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Recurring payments" subtitle={SUBTITLE} />

      {payments.length === 0
        ? (
          <>
            {!wantsNew && (
              <EmptyState
                variant="setup"
                title="Nothing recurring yet"
                description="Add the payments that come round again, like rent, school fees or a TV subscription, and your salary. We’ll show what’s due next and remind you before it is."
                action={
                  <Link
                    href="/recurring?new=1"
                    className="inline-flex min-h-11 items-center rounded-control bg-accent px-4 py-2.5 text-sm font-semibold text-accent-foreground"
                  >
                    Add a recurring payment
                  </Link>
                }
              />
            )}
            {wantsNew && add}
          </>
        )
        : (
          <>
            {totals.length > 0 && (
              <section aria-label="Each month, roughly" className={card}>
                <ul className="flex flex-col gap-1">
                  {totals.map((t) => {
                    const out = t.outMinor > 0n;
                    const inn = t.inMinor > 0n;
                    return (
                      <li key={t.currency} className="text-sm text-text-secondary">
                        About{" "}
                        {out && (
                          <>
                            <InsightAmount className="font-semibold" text={formatMoney(t.outMinor, t.currency)} />{" "}
                            a month going out
                          </>
                        )}
                        {out && inn && " · "}
                        {inn && (
                          <>
                            <InsightAmount
                              className="font-semibold"
                              tone="positive"
                              text={formatMoney(t.inMinor, t.currency)}
                            />{" "}
                            {out ? "coming in" : "a month coming in"}
                          </>
                        )}
                      </li>
                    );
                  })}
                </ul>
                {overdueCount > 0 && (
                  <p className="mt-2 text-sm font-medium text-attention">
                    {overdueCount === 1
                      ? "1 payment is past due. Mark it paid, or skip it."
                      : `${overdueCount} payments are past due. Mark them paid, or skip them.`}
                  </p>
                )}
                {totals.length > 1 && (
                  <p className="mt-2 text-xs text-text-muted">Currencies are never added together or converted.</p>
                )}
              </section>
            )}

            {add}

            {list("Coming up", active)}
            {list("Paused", paused, "No reminders while paused.")}
            {list("Ended", ended, "Past their end date. Edit one to set a later end date and start it again.")}
          </>
        )}
    </div>
  );
}

import Link from "next/link";
import { EmptyState } from "../../../components/EmptyState";
import { MoneyAmount } from "../../../components/MoneyAmount";
import { PageHeader } from "../../../components/PageHeader";
import { displayName } from "../../../lib/display-name";
import { formatDateTime } from "../../../lib/format";
import { getVoidedTransactions } from "../../../lib/transaction-void";
import { voidReasonLabel } from "../../../lib/transaction-void-rules";

export const dynamic = "force-dynamic";

export default async function VoidedTransactionsPage() {
  const rows = await getVoidedTransactions();
  return (
    <div>
      <PageHeader
        title="Voided entries"
        subtitle="Kept as a record, left out of every total. Open one to put it back."
      />
      {!rows ? (
        <EmptyState title="Couldn't load voided entries" description="Reload this page to try again." />
      ) : rows.length === 0 ? (
        <EmptyState title="No voided entries" />
      ) : (
        <ul className="divide-y divide-border-subtle rounded-card border border-border-subtle bg-surface px-4">
          {rows.map((t) => (
            <li key={t.id}>
              <Link
                href={`/transactions/${t.id}`}
                className="flex min-h-11 items-center justify-between gap-3 py-3"
              >
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium text-text-primary">{displayName(t)}</span>
                  <span className="block text-xs text-text-muted">
                    {formatDateTime(t.occurred_at)} · {voidReasonLabel(t.void_reason)}
                  </span>
                </span>
                <MoneyAmount amountRwf={t.amount_rwf} currency={t.currency} size="sm" unsigned />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

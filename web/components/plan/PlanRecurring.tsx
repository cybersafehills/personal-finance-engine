import Link from "next/link";
import { Sensitive } from "../Sensitive";
import { formatMoney, isSupportedCurrency } from "../../lib/money";
import { shortDate, type RecurringRow } from "../../lib/recurring/recurring-display";

/**
 * Plan's "Recurring payments": what is due next, with the way to the full page.
 * Like the phone's Plan, it shows a few and never more than that.
 */
export function PlanRecurring({ payments, today }: { payments: RecurringRow[]; today: string }) {
  const active = payments
    .filter((p) => p.status === "active")
    .sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate));
  const shown = active.slice(0, 3);

  return (
    <section aria-label="Recurring payments" className="mt-8">
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-text-primary">Recurring payments</h2>
        <Link href="/recurring" className="text-sm font-medium text-accent hover:underline">
          {active.length > 0 ? "See all" : "Add one"}
        </Link>
      </div>
      {shown.length === 0
        ? (
          <p className="text-sm text-text-secondary">
            Rent, fees, subscriptions and salary that come round again. OneLedger reminds you; it never pays for you.
          </p>
        )
        : (
          <ul className="flex flex-col divide-y divide-border-subtle rounded-card border border-border-subtle bg-surface">
            {shown.map((p) => (
              <li key={p.id}>
                <Link href={`/recurring#recurring-${p.id}`} className="flex min-h-11 items-center justify-between gap-3 px-4 py-3 text-sm hover:bg-background">
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate font-medium text-text-primary">{p.name}</span>
                    <span className="text-xs text-text-muted">
                      {p.direction === "in" ? "Due in" : "Due"} {shortDate(p.nextDueDate, today)}
                    </span>
                  </span>
                  <span className="shrink-0 tabular-nums text-text-primary">
                    <Sensitive>
                      {p.amountVaries ? "about " : ""}
                      {isSupportedCurrency(p.currency)
                        ? formatMoney(BigInt(p.amountMinor), p.currency)
                        : `${p.amountMinor} ${p.currency}`}
                    </Sensitive>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
    </section>
  );
}

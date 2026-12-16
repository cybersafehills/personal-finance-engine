import { notFound } from "next/navigation";
import { EmptyState } from "../../../components/EmptyState";
import { PageHeader } from "../../../components/PageHeader";
import { InsightAmount } from "../../../components/insights/InsightAmount";
import { card, changeText, Figure, names, PeriodForm, TooMuchActivity, WalletTable } from "../../../components/insights/PlanViewParts";
import { workspaceHasFeature } from "../../../lib/entitlements/gate";
import type { BusinessCashFlow, CashFlowCategory } from "../../../lib/insights/business-cash-flow";
import { formatBps, formatMoney } from "../../../lib/insights/insights-facts";
import { getInsightsContext } from "../../../lib/insights/insights-page-data";
import { isOrganisationSpace, loadBusinessView } from "../../../lib/insights/plan-views-data";
import { resolvePagePeriod } from "../../../lib/insights/plan-views-period";

export const dynamic = "force-dynamic";

const tone = (v: bigint) => v > 0n ? "positive" as const : v < 0n ? "negative" as const : "neutral" as const;

function CategoryList({ title, rows, currency }: { title: string; rows: CashFlowCategory[]; currency: string }) {
  return (
    <div className={card}>
      <h3 className="mb-2 text-sm font-semibold text-text-primary">{title}</h3>
      {rows.length === 0 ? <p className="text-sm text-text-muted">Nothing in this period.</p> : (
        <ul className="divide-y divide-border-subtle">
          {rows.map((c) => (
            <li key={c.category} className="flex items-baseline justify-between gap-3 py-2 text-sm">
              <span className="text-text-primary">
                {c.category}
                <span className="block text-xs text-text-muted">{changeText(c.comparison, currency)}</span>
              </span>
              <span className="text-right">
                <InsightAmount text={formatMoney(c.amountMinor, currency)} />
                <span className="block text-xs tabular-nums text-text-muted">{formatBps(c.shareBps)}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function CashLeftText({ b }: { b: BusinessCashFlow }) {
  const { days, moreThanAYear, balance } = b.cashLeft;
  if (balance.totalMinor === null) return <>No wallet has a known balance, so this can’t be worked out.</>;
  return (
    <>
      <InsightAmount kind="balance" text={formatMoney(balance.totalMinor, b.currency)} /> in {balance.walletsCounted} wallet{balance.walletsCounted === 1 ? "" : "s"} now.{" "}
      {days === null
        ? "There isn’t enough recent spending to say how long it would last."
        : moreThanAYear
        ? "If no money came in, it would cover more than a year of spending at this period’s pace."
        : `If no money came in, it would cover about ${days} day${days === 1 ? "" : "s"} of spending at this period’s pace.`}
      {balance.unknown.length > 0 && ` Not counted, balance not known: ${names(balance.unknown)}.`}
      {balance.outOfDate.length > 0 && ` May be out of date: ${names(balance.outOfDate)}.`}
    </>
  );
}

function Block({ b, many }: { b: BusinessCashFlow; many: boolean }) {
  const money = (v: bigint) => formatMoney(v, b.currency);
  return (
    <section aria-label={`${b.currency} cash flow`} className="flex flex-col gap-3">
      {many && <h2 className="text-base font-semibold text-text-primary">{b.currency}</h2>}
      <div className="grid gap-3 sm:grid-cols-3">
        <Figure title="Money in" amount={money(b.moneyInMinor)} tone="positive" note={changeText(b.compare.moneyIn, b.currency)} />
        <Figure title="Money out" amount={money(b.moneyOutMinor)} note={changeText(b.compare.moneyOut, b.currency)} />
        <Figure title="Net (in minus out)" amount={formatMoney(b.netMinor, b.currency, { signed: true })} tone={tone(b.netMinor)} note={changeText(b.compare.net, b.currency)} />
      </div>
      <div className={`${card} flex flex-col gap-2 text-sm text-text-secondary`}>
        <h3 className="text-sm font-semibold text-text-primary">Cash on hand</h3>
        <p><CashLeftText b={b} /></p>
        {b.pace && (
          <p>
            An average week: <InsightAmount text={money(b.pace.inMinor)} /> in, <InsightAmount text={money(b.pace.outMinor)} /> out, over {b.pace.days} days.
          </p>
        )}
        {b.balances && (
          <p>
            Balance at the start of the period <InsightAmount kind="balance" text={money(b.balances.openingMinor)} />, at the end{" "}
            <InsightAmount kind="balance" text={money(b.balances.closingMinor)} />
            {b.balances.leftOut.length > 0 && `. Not counted, no recorded balance: ${names(b.balances.leftOut)}`}.
          </p>
        )}
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        <CategoryList title="Where money came from" rows={b.inByCategory} currency={b.currency} />
        <CategoryList title="Where money went" rows={b.outByCategory} currency={b.currency} />
      </div>
      {(b.wallets.length > 0 || b.other) && (
        <div className={card}>
          <h3 className="mb-2 text-sm font-semibold text-text-primary">By wallet</h3>
          <WalletTable wallets={b.wallets} other={b.other} currency={b.currency} />
        </div>
      )}
    </section>
  );
}

export default async function BusinessCashFlowPage({ searchParams }: PageProps<"/insights/business">) {
  const ctx = await getInsightsContext();
  if (!ctx || !await isOrganisationSpace(ctx.workspaceId)) notFound();
  const { query, customLocked, period, label } = await resolvePagePeriod(ctx, await searchParams);
  const download = new URLSearchParams({ period: query.preset, from: query.fromKey, to: query.toKey });
  const csv = (
    <a href={`/insights/business/export?${download}`} className="inline-flex min-h-11 items-center text-sm font-medium text-accent hover:underline">
      Download CSV
    </a>
  );

  if (!await workspaceHasFeature(ctx.workspaceId, "business_cash_flow")) {
    return (
      <div>
        <PageHeader title="Business cash flow" subtitle={label} backHref="/insights" backLabel="Insights" action={csv} />
        <EmptyState title="Included with Business" description="See where your business’s money came from, where it went, and how long your cash would last. You can still download your figures." />
      </div>
    );
  }
  const view = await loadBusinessView(ctx.workspaceId, period);
  const hasActivity = !!view && view.blocks.length > 0;
  return (
    <div className="flex flex-col gap-4">
      <div>
        <PageHeader title="Business cash flow" subtitle={label} backHref="/insights" backLabel="Insights" action={hasActivity ? csv : undefined} />
        <PeriodForm action="/insights/business" query={query} customLocked={customLocked} />
      </div>
      {!view ? <TooMuchActivity /> : !hasActivity
        ? <EmptyState title="No activity in this period" description="Money in and out of this business appears here once transactions are recorded." />
        : view.blocks.map((b) => <Block key={b.currency} b={b} many={view.blocks.length > 1} />)}
      {hasActivity && (
        <p className="text-xs text-text-muted">
          Worked out from transactions recorded in this Space. Transfers between your own wallets are not counted. This is not an accounting statement.
        </p>
      )}
    </div>
  );
}

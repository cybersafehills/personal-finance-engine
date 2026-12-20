import { notFound } from "next/navigation";
import { EmptyState } from "../../../components/EmptyState";
import { PageHeader } from "../../../components/PageHeader";
import { InsightAmount } from "../../../components/insights/InsightAmount";
import { card, changeText, Figure, names, PeriodForm, TooMuchActivity, WalletTable } from "../../../components/insights/PlanViewParts";
import { workspaceHasFeature } from "../../../lib/entitlements/gate";
import { formatMoney } from "../../../lib/insights/insights-facts";
import { getInsightsContext } from "../../../lib/insights/insights-page-data";
import { loadWalletsView } from "../../../lib/insights/plan-views-data";
import { resolvePagePeriod } from "../../../lib/insights/plan-views-period";
import type { CombinedForecast, WalletsCurrency } from "../../../lib/insights/wallets-overview";

export const dynamic = "force-dynamic";

const days = (n: number) => `${n} day${n === 1 ? "" : "s"}`;
const tone = (v: bigint) => v > 0n ? "positive" as const : v < 0n ? "negative" as const : "neutral" as const;

function BalanceNote({ c }: { c: WalletsCurrency }) {
  const { unknown, outOfDate, walletsCounted, totalMinor } = c.balance;
  if (totalMinor === null) return <>No wallet has a known balance yet</>;
  return (
    <>
      Across {walletsCounted} wallet{walletsCounted === 1 ? "" : "s"}
      {unknown.length > 0 && <>. Not counted, balance not known: {names(unknown)}</>}
      {outOfDate.length > 0 && <>. May be out of date: {names(outOfDate)}</>}
    </>
  );
}

function Outlook({ f }: { f: CombinedForecast }) {
  const money = (v: number) => formatMoney(BigInt(v), f.currency);
  return (
    <section aria-labelledby="outlook" className={card}>
      <h2 id="outlook" className="text-sm font-semibold text-text-primary">The next {f.horizonDays} days</h2>
      <p className="mt-1 text-sm text-text-secondary">
        {f.runsOutInDays === null
          ? `At your usual pace, your money lasts the next ${f.horizonDays} days.`
          : f.runsOutInDays === 0
          ? "Together, your wallets are already at zero or below."
          : `At your usual pace, your money across all wallets may run out in about ${days(f.runsOutInDays)}.`}
      </p>
      <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-3">
        <div><dt className="text-xs text-text-muted">Now</dt><dd><InsightAmount kind="balance" text={money(f.openingMinor)} /></dd></div>
        <div><dt className="text-xs text-text-muted">In {days(f.horizonDays)}, at your usual pace</dt><dd><InsightAmount kind="balance" text={money(f.estimatedEndMinor)} /></dd></div>
        <div><dt className="text-xs text-text-muted">If no money comes in</dt><dd><InsightAmount kind="balance" text={money(f.noIncomeEndMinor)} /></dd></div>
      </dl>
      {f.shortWallets.length > 0 && (
        <ul className="mt-3 flex flex-col gap-1 text-sm text-text-secondary">
          {f.shortWallets.map((w) => (
            <li key={w.walletId}>
              {w.inDays === 0 ? `${w.name} is already at zero or below.` : `${w.name} may run out in about ${days(w.inDays)} on its own.`}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-xs text-text-muted">
        An estimate from recent activity in {f.walletsCounted} wallet{f.walletsCounted === 1 ? "" : "s"}, not a guarantee.
      </p>
    </section>
  );
}

export default async function WalletsTogetherPage({ searchParams }: PageProps<"/insights/wallets">) {
  const ctx = await getInsightsContext();
  if (!ctx) notFound();
  const { query, customLocked, period, label } = await resolvePagePeriod(ctx, await searchParams);
  const header = <PageHeader title="All wallets together" subtitle={label} backHref="/insights" backLabel="Insights" />;

  if (!await workspaceHasFeature(ctx.workspaceId, "multi_wallet_insights")) {
    return (
      <div>
        {header}
        <EmptyState title="Included with Personal Plus and Business" description="See every wallet’s balance, activity and outlook in one place. Each wallet on its own stays available." />
      </div>
    );
  }
  const view = await loadWalletsView(ctx.workspaceId, period);
  const shown = view?.currencies.filter((c) => c.wallets.length > 0 || c.other) ?? [];
  return (
    <div className="flex flex-col gap-4">
      <div>
        {header}
        <PeriodForm action="/insights/wallets" query={query} customLocked={customLocked} />
      </div>
      {!view ? <TooMuchActivity /> : shown.length === 0
        ? <EmptyState variant="setup" title="No wallets yet" description="Add a wallet to see your money together here." />
        : (
          <>
            {shown.map((c) => (
              <section key={c.currency} aria-label={`${c.currency}, all wallets`} className="flex flex-col gap-3">
                {shown.length > 1 && <h2 className="text-base font-semibold text-text-primary">{c.currency}</h2>}
                <div className={card}>
                  <h3 className="text-xs font-medium text-text-muted">Total balance now</h3>
                  <p className="mt-1 text-2xl font-semibold">
                    {c.balance.totalMinor === null ? "—" : <InsightAmount kind="balance" text={formatMoney(c.balance.totalMinor, c.currency)} />}
                  </p>
                  <p className="mt-1 text-xs text-text-muted"><BalanceNote c={c} /></p>
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  <Figure title="Money in" amount={formatMoney(c.moneyInMinor, c.currency)} tone="positive" note={changeText(c.compare.moneyIn, c.currency)} />
                  <Figure title="Money out" amount={formatMoney(c.moneyOutMinor, c.currency)} note={changeText(c.compare.moneyOut, c.currency)} />
                  <Figure title="Net (in minus out)" amount={formatMoney(c.netMinor, c.currency, { signed: true })} tone={tone(c.netMinor)} note={changeText(c.compare.net, c.currency)} />
                </div>
                <div className={card}>
                  <h3 className="mb-2 text-sm font-semibold text-text-primary">Wallet by wallet</h3>
                  <WalletTable wallets={c.wallets} other={c.other} currency={c.currency} />
                  {c.ownTransfers.count > 0 && (
                    <p className="mt-2 text-xs text-text-muted">Transfers between your own wallets are not counted as money in or out.</p>
                  )}
                </div>
              </section>
            ))}
            {view.forecast && <Outlook f={view.forecast} />}
            {shown.length > 1 && <p className="text-xs text-text-muted">Each currency is totalled separately.</p>}
          </>
        )}
    </div>
  );
}

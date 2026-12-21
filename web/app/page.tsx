import Link from "next/link";
import { Suspense } from "react";
import { cookies } from "next/headers";
import { SignInGreeting } from "../components/brand/SignInGreeting";
import { SIGNIN_GREETING_COOKIE } from "../lib/brand/signin-greeting";
import { redirect } from "next/navigation";
import {
  getActiveWorkspaceId,
  getCategoryTotals,
  getDashboardBudgetSummary,
  getHouseholdSpendingBreakdown,
  getOnboardingState,
  getProfileOnboarding,
  getRecentTransactions,
  getTodayTotals,
} from "../lib/queries";
import {
  getOnboardingJourney,
  isOnboardingJourneyEnabled,
} from "../lib/onboarding/journey";
import {
  getIntelligenceInsights,
  isIntelligenceEnabled,
} from "../lib/intelligence/insights";
import { BalanceCard } from "../components/BalanceCard";
import { BalanceCarousel } from "../components/BalanceCarousel";
import { SwitchSpaceButton } from "../components/SwitchSpaceButton";
import { getHomeBalance, getHomeSpaceNotice, getHomeWalletCards } from "../lib/wallets/home-balance-data";
import { isOneLedger3FlagEnabled } from "../lib/oneledger3-flags";
import { IntelligenceCard } from "../components/IntelligenceCard";
import { OnboardingCard } from "../components/OnboardingCard";
import { OnboardingJourneyCard } from "../components/OnboardingJourneyCard";
import {
  FirstInsightCard,
  FirstTransactionReviewCard,
} from "../components/FirstRunCards";
import { SummaryMetric } from "../components/SummaryMetric";
import { BudgetEndedCard } from "../components/BudgetEndedCard";
import { monthPeriodFor } from "../lib/budget-period";
import { kigaliDateKey } from "../lib/kigali-time";
import { DashboardTransactionItem } from "../components/DashboardTransactionItem";
import { SenderPhotosScope } from "../components/transfer-photos/SenderPhotosScope";
import { HouseholdSpendingCard } from "../components/HouseholdSpendingCard";
import { SaveOnSavings } from "../components/pay/SaveOnSavings";
import { EmptyState } from "../components/EmptyState";
import { QuickTransfer } from "../components/home/QuickTransfer";
import { HomeCashFlow } from "../components/home/HomeCashFlow";
import { HomeSection } from "../components/home/HomeSection";
import { WalletStrip } from "../components/home/WalletStrip";
import { BudgetForecast } from "../components/home/BudgetForecast";
import { BudgetRing } from "../components/home/BudgetRing";
import { ReportBanner } from "../components/home/ReportBanner";
import { getHomeMonthlyReport } from "../lib/home/monthly-report-data";
import { getHomeQuickContacts } from "../lib/home/quick-contacts-data";
import { isHomeCashFlowEnabled } from "../lib/home/home-insights";
import { ExperienceDiscoveryCard } from "../components/app-experience/ExperienceDiscoveryCard";
import { experienceDiscoveryVisible, getAppExperienceState } from "../lib/app-experience/state";

// Always read live from the database - this is a live balance/transaction
// view, not cacheable content.
export const dynamic = "force-dynamic";

const RECENT_TRANSACTIONS_LIMIT = 3;

export default async function HomePage() {
  const profileOnboarding = await getProfileOnboarding();
  if (profileOnboarding?.step === "profile") redirect("/onboarding/profile");
  if (profileOnboarding?.step === "preferences") redirect("/onboarding/preferences");

  const journeyEnabled = isOnboardingJourneyEnabled();
  const activeWorkspaceId = await getActiveWorkspaceId();
  const intelligenceEnabled = isIntelligenceEnabled(activeWorkspaceId);
  // Typing a balance in needs the wallets feature; without it the card keeps its plain "—".
  const balancePromptOn = !!activeWorkspaceId &&
    isOneLedger3FlagEnabled(process.env, "BALANCE_PROVENANCE", activeWorkspaceId);

  const [
    balance,
    today,
    recentTransactions,
    budgetSummary,
    householdSpending,
    onboarding,
    journey,
    categoryTotals,
    insights,
    walletCards,
    quickContacts,
    monthlyReport,
  ] = await Promise.all([
    getHomeBalance(),
    getTodayTotals(),
    getRecentTransactions(RECENT_TRANSACTIONS_LIMIT),
    getDashboardBudgetSummary(),
    getHouseholdSpendingBreakdown(),
    getOnboardingState(),
    journeyEnabled ? getOnboardingJourney() : Promise.resolve(null),
    journeyEnabled ? getCategoryTotals() : Promise.resolve([]),
    intelligenceEnabled ? getIntelligenceInsights() : Promise.resolve(null),
    getHomeWalletCards(),
    getHomeQuickContacts(),
    getHomeMonthlyReport(),
  ]);

  // Holds the charts' place while they stream, so the wallets below don't jump.
  const hasCashFlow = await isHomeCashFlowEnabled();

  // Wallets live in a Space. If this one has none but another does, say so
  // (and offer the switch) rather than quietly showing the old single card.
  const spaceNotice = walletCards ? null : await getHomeSpaceNotice();

  // Release 3 first-run surfaces (ADR 0012), dark unless
  // ONBOARDING_JOURNEY_ENABLED. Exactly one shows at a time, in journey
  // order: the first-transaction review card, then the first insight,
  // then the plain checklist - and none once the journey is complete or
  // the checklist is dismissed.
  const milestone = (key: string) =>
    journey?.steps.find((s) => s.key === key)?.done ?? false;
  const topSpendCategory = categoryTotals.find(
    (c) => c.category !== "Uncategorized" && c.totalRwf > 0,
  );
  const firstRun = !journeyEnabled || !journey
    ? { kind: "none" as const }
    : milestone("first_real_transaction") &&
        !milestone("first_review_completed") && recentTransactions.length > 0
    ? { kind: "review" as const }
    : milestone("first_review_completed") && !milestone("first_insight_seen") &&
        topSpendCategory
    ? { kind: "insight" as const }
    : !journey.complete && !onboarding.dismissed
    ? { kind: "checklist" as const }
    : { kind: "none" as const };

  const budgetRing = <BudgetRing budget={budgetSummary} />;
  // The right column always holds the budget card, so the main one is 2/3 wide.
  const mainColumnSpan = "lg:col-span-2";

  // Straight after an explicit sign-in only, and never in front of first-run
  // setup.
  const greetingToken = (await cookies()).get(SIGNIN_GREETING_COOKIE)?.value ?? null;

  // The App Experience announcement: once, never over first-run setup.
  const experience = await getAppExperienceState();
  const showExperienceIntro = experienceDiscoveryVisible(experience, "announcement", firstRun.kind !== "none" || onboarding.showNudge);

  return (
    <div className="flex flex-col gap-5">
      {showExperienceIntro ? <ExperienceDiscoveryCard surface="announcement" /> : null}
      <div className="empty:hidden">
        <SignInGreeting
          token={greetingToken}
          show={firstRun.kind === "none" && !onboarding.showNudge}
        />
      </div>
      {householdSpending && (
        <div className="flex flex-col gap-3">
          <h1 className="text-lg font-semibold text-text-primary">
            {householdSpending.workspaceName}
          </h1>
          <HouseholdSpendingCard breakdown={householdSpending} />
        </div>
      )}

      {/* Single column on mobile/tablet, in the mobile app's Home order
          (balance, today's totals, quick transfer, recent transactions,
          budget, insights, spending, cash flow, wallets). At lg: and up this
          becomes a 2:1 two-column grid (§10) - the wider left column
          spans both grid columns via col-span-2, while budget/attention
          get explicit col-start-3 placement into the narrower right
          column, so document/reading order stays identical across
          breakpoints and only the visual position changes. */}
      <div className="flex flex-col gap-5 lg:grid lg:grid-cols-3 lg:items-start lg:gap-5">
      {firstRun.kind === "none" && onboarding.showNudge && (
        <div className={`lg:col-start-1 ${mainColumnSpan}`}>
          <OnboardingCard snapshot={onboarding} />
        </div>
      )}

      {firstRun.kind !== "none" && journey && (
        <div className={`lg:col-start-1 ${mainColumnSpan}`}>
          {firstRun.kind === "checklist" && (
            <OnboardingJourneyCard journey={journey} />
          )}
          {firstRun.kind === "review" && recentTransactions[0] && (
            <FirstTransactionReviewCard
              transactionId={recentTransactions[0].id}
              counterparty={recentTransactions[0].counterparty_name}
              amountRwf={recentTransactions[0].net_effect_rwf}
              category={recentTransactions[0].category ??
                recentTransactions[0].suggested_category}
            />
          )}
          {firstRun.kind === "insight" && topSpendCategory && (
            <FirstInsightCard
              topCategory={topSpendCategory.category}
              topCategoryTotalRwf={topSpendCategory.totalRwf}
            />
          )}
        </div>
      )}

      <div className={`lg:col-start-1 ${mainColumnSpan}`}>
        {spaceNotice && (
          <div className="mb-3 flex flex-col gap-2 rounded-card border border-border-subtle bg-surface p-4">
            <p className="text-sm text-text-primary">
              You&apos;re in {spaceNotice.activeName ?? "this Space"}, which has no wallets.
              {" "}Your wallets are in {spaceNotice.others.map((o) => o.name).join(", ")}.
            </p>
            <div className="flex flex-wrap gap-2">
              {spaceNotice.others.slice(0, 3).map((o) => (
                <SwitchSpaceButton key={o.id} workspaceId={o.id} name={o.name} />
              ))}
            </div>
          </div>
        )}
        {walletCards
          ? (
            <BalanceCarousel
              cards={walletCards}
              corner={budgetRing}
              cornerCurrency={budgetSummary?.isCurrent ? budgetSummary.currency : undefined}
            />
          )
          : (
            <BalanceCard
              balanceRwf={balance?.amountRwf ?? null}
              asOfIso={balance?.asOfIso ?? null}
              label={balance?.label}
              walletCount={balance?.walletCount}
              excludedCount={balance?.excludedCount}
              // Wallets on, and none with a balance yet: send them to add one.
              addBalanceHref={balancePromptOn ? "/wallets" : undefined}
              // This card's figure is in RWF, so another currency's budget stays off it.
              corner={!budgetSummary?.isCurrent || budgetSummary.currency === "RWF" ? budgetRing : undefined}
            />
          )}
      </div>

      <section
        aria-label="Today's activity"
        className={`grid grid-cols-2 gap-3 lg:col-start-1 ${mainColumnSpan}`}
      >
        {(today.byCurrency?.length ? today.byCurrency : [{ currency: "RWF", receivedMinor: 0, sentMinor: 0 }]).map((flow) => (
          <div key={flow.currency} className="contents">
            <SummaryMetric label="Received today" amountRwf={flow.receivedMinor} currency={flow.currency} />
            <SummaryMetric label="Spent today" amountRwf={-flow.sentMinor} currency={flow.currency} />
          </div>
        ))}
      </section>

      {monthlyReport && (
        <div className={`empty:hidden lg:col-start-1 ${mainColumnSpan}`}>
          <ReportBanner report={monthlyReport} />
        </div>
      )}

      {quickContacts && (
        <div className={`min-w-0 lg:col-start-1 ${mainColumnSpan}`}>
          <QuickTransfer contacts={quickContacts} />
        </div>
      )}

      <section className={`rounded-card border border-border-subtle bg-surface p-1.5 lg:col-start-1 ${mainColumnSpan}`}>
        <div className="flex items-center justify-between px-3 pb-1 pt-2">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-text-muted">
            Recent transactions
          </h2>
          <Link
            href="/transactions"
            className="rounded px-1 text-sm font-medium text-accent hover:underline"
          >
            View all
          </Link>
        </div>
        {recentTransactions.length === 0 ? (
          <EmptyState
            title="No transactions yet"
            description="New MoMo transactions will appear here automatically."
          />
        ) : (
          <SenderPhotosScope transactions={recentTransactions}>
            <div className="flex flex-col divide-y divide-border-subtle">
              {recentTransactions.map((transaction) => (
                <DashboardTransactionItem
                  key={transaction.id}
                  transaction={transaction}
                  showDate
                />
              ))}
            </div>
          </SenderPhotosScope>
        )}
      </section>

      {/* A finished month offers the roll-over; otherwise the forecast, which
          also says when no budget covers today. */}
      <div className="lg:col-start-3 lg:row-span-4 lg:row-start-1">
        {budgetSummary?.ended
          ? (
            <BudgetEndedCard
              budgetId={budgetSummary.budgetId}
              budgetName={budgetSummary.budgetName}
              periodEnd={budgetSummary.periodEnd}
              monthName={monthPeriodFor(kigaliDateKey(new Date().toISOString())).monthName}
            />
          )
          : <BudgetForecast budget={budgetSummary} />}
      </div>

      {insights && (
        <div className={`lg:col-start-1 ${mainColumnSpan}`}>
          <IntelligenceCard insights={insights} />
        </div>
      )}

      {/* Save On summary: only once it has saved (or is saving) something. */}
      <div className={`empty:hidden lg:col-start-1 ${mainColumnSpan}`}>
        <SaveOnSavings compact />
      </div>

      <Suspense
        fallback={hasCashFlow
          ? <div aria-hidden="true" className={`h-96 rounded-card border border-border-subtle bg-surface lg:col-start-1 ${mainColumnSpan}`} />
          : null}
      >
        <HomeCashFlow className={`lg:col-start-1 ${mainColumnSpan}`} />
      </Suspense>

      {/* Each wallet's own balance, at the foot of Home. */}
      {walletCards && (
        <div className={`lg:col-start-1 ${mainColumnSpan}`}>
          <HomeSection title="Your wallets" action={{ href: "/wallets", label: "Manage" }}>
            <WalletStrip cards={walletCards} />
          </HomeSection>
        </div>
      )}
      </div>
    </div>
  );
}

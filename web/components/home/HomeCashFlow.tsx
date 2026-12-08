import { getHomeCashFlow } from "../../lib/home/home-insights";
import { CashFlowChart } from "./CashFlowChart";
import { HomeSection } from "./HomeSection";
import { SpendingBreakdown } from "./SpendingBreakdown";

// Home's spending breakdown and six-month trend. They read months of
// transactions, so Home streams them in rather than waiting on them.
// Renders nothing when Insights is off for this Space.

export async function HomeCashFlow({ className }: { className: string }) {
  const cashFlow = await getHomeCashFlow();
  if (!cashFlow) return null;
  return (
    <div className={`flex flex-col gap-5 ${className}`}>
      {cashFlow.state === "error"
        ? (
          <HomeSection title="Cash flow">
            <p className="text-sm text-text-muted">
              We couldn&apos;t load your spending and cash flow. Reload to try again.
            </p>
          </HomeSection>
        )
        : (
          <>
            <HomeSection title="Spending breakdown · this month">
              <SpendingBreakdown blocks={cashFlow.spending} />
            </HomeSection>
            <HomeSection
              title="Cash flow · 6 months"
              action={{ href: "/cash-flow", label: "See details" }}
            >
              <CashFlowChart blocks={cashFlow.trend} />
            </HomeSection>
          </>
        )}
    </div>
  );
}

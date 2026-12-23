import { totals } from "@/features/budgets/display";
import type { Budget } from "@/features/budgets/types";
import { allocationText } from "@/features/budgets/words";
import { kigaliDayBoundsUtc } from "@/lib/kigali-time";
import { getLocale } from "@/i18n/store";
import { formatMoney, type SupportedCurrency } from "@/lib/money";

/** What the widget draws; `Snapshot` in plugins/ios-budget-widget.cjs reads the same shape. */
export type WidgetSnapshot = { lang?: "en" | "fr" } & (
  | { state: "waiting" | "none" | "hidden" }
  | {
      state: "ready";
      figures: {
        currency: SupportedCurrency;
        amount: string;
        total: string;
        over: boolean;
        left: number;
        endsAt: number;
        updatedAt: number;
        rows: { name: string; amount: string; over: boolean }[];
      };
    });

/** The figure alone, in the app's number style: the widget shows the currency apart. */
function figure(minor: number, currency: SupportedCurrency): string {
  return formatMoney(BigInt(Math.abs(Math.round(minor))), currency).replace(/[^\d.,\u00a0]/g, "").trim();
}

// The widget has English and French; everything else reads as English in the app too.
const widgetLang = () => (getLocale() === "fr" ? "fr" as const : "en" as const);

export const hiddenSnapshot = (): WidgetSnapshot => ({ lang: widgetLang(), state: "hidden" });

/** The same total as Home's budget card. Hidden amounts are left out, not just covered. */
export function widgetSnapshot(budget: Budget | null, hidden: boolean, updatedAt: Date): WidgetSnapshot {
  const lang = widgetLang();
  if (!budget) return { lang, state: "none" };
  if (hidden) return hiddenSnapshot();
  const sum = totals(budget.allocations);
  if (sum.targetMinor <= 0) return { lang, state: "none" };
  const { currency } = budget;
  return {
    lang,
    state: "ready",
    figures: {
      currency,
      amount: figure(sum.remainingMinor, currency),
      total: figure(sum.targetMinor, currency),
      over: sum.remainingMinor < 0,
      left: Math.min(1, Math.max(0, sum.remainingMinor / sum.targetMinor)),
      endsAt: kigaliDayBoundsUtc(budget.periodEnd).endUtc.getTime() / 1000 + 0.001,
      updatedAt: updatedAt.getTime() / 1000,
      // The medium size has room for three: the ones closest to running out.
      rows: budget.allocations
        .filter((a) => a.targetMinor > 0)
        .sort((a, b) => b.actualMinor / b.targetMinor - a.actualMinor / a.targetMinor)
        .slice(0, 3)
        .map((a) => ({ name: allocationText(a), amount: figure(a.targetMinor - a.actualMinor, currency), over: a.actualMinor > a.targetMinor })),
    },
  };
}

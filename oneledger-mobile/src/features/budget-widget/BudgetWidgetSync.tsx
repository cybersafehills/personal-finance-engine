import { useCallback, useEffect } from "react";

import { fetchBudgets, fetchWallets } from "@/api/mobile-api";
import { budgetsOn } from "@/features/budgets/display";
import { usePrivacy } from "@/features/privacy/PrivacyProvider";
import { useQuery } from "@/hooks/useQuery";
import { useLocale } from "@/i18n/store";
import { kigaliDateKey } from "@/lib/kigali-time";

import { closeWidget, closeWidgetUnless, openWidget, writeWidget } from "./native";
import { hiddenSnapshot, widgetSnapshot } from "./snapshot";
import { useBudgetWidget } from "./useBudgetWidget";

/** Keeps the Left to spend widget current while the app is open. Draws nothing. */
export function BudgetWidgetSync() {
  const { scope, on } = useBudgetWidget();
  useEffect(() => {
    if (!scope) return;
    if (on === null) closeWidgetUnless(scope);
    else if (!on) closeWidget();
  }, [scope, on]);
  return scope && on ? <Writer key={scope} scope={scope} /> : null;
}

/** The budget Home shows: with several currencies, the one of the main wallet. */
async function loadBudget() {
  const at = new Date();
  const result = await fetchBudgets();
  if (!result.ok) throw new Error(result.message);
  const running = budgetsOn(result.budgets, kigaliDateKey(at.toISOString()));
  if (new Set(running.map((b) => b.currency)).size < 2) return { budget: running[0] ?? null, at };
  const wallets = await fetchWallets();
  const main = wallets.ok ? wallets.wallets.find((w) => w.isPrimary)?.currency : undefined;
  return { budget: running.find((b) => b.currency === (main ?? "RWF")) ?? running[0], at };
}

function Writer({ scope }: { scope: string }) {
  const { amountsHidden, loading } = usePrivacy();
  const locale = useLocale();
  const { data } = useQuery(useCallback(() => loadBudget(), []));
  // Before the first write below: a scope that is not open may not write.
  useEffect(() => openWidget(scope), [scope]);
  useEffect(() => {
    if (loading) return;
    if (data) writeWidget(scope, widgetSnapshot(data.budget, amountsHidden, data.at));
    // Without a fresh budget (offline, say) a figure saved earlier must still be covered.
    else if (amountsHidden) writeWidget(scope, hiddenSnapshot());
  }, [scope, data, amountsHidden, loading, locale]);
  return null;
}

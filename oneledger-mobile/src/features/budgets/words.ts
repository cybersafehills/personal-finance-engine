// The allocation names and alert sentences the server writes (web/lib/budget-alert-text.ts).
import { serverMoney } from "@/features/bills/server-words";
import { getMessages, lookup, messagesFor } from "@/i18n/messages";
import { getLocale } from "@/i18n/store";

import type { BudgetAlert, BudgetAllocation } from "./types";

export const allocationText = (a: Pick<BudgetAllocation, "type" | "label">): string =>
  lookup(getMessages().planning.budgets.allocations, a.type) ?? a.label;

/** The alert id says which sentence it is; the figures are read out of the English one. */
export function alertText({ id, message }: BudgetAlert): string {
  if (getLocale() !== "fr") return message;
  const words = getMessages().planning.budgets;
  const alerts = words.alerts;
  const name = (type: string) => lookup(words.allocations, type) ?? lookup(messagesFor("en").planning.budgets.allocations, type) ?? type;
  const allocation = /^allocation-(watch|at-risk|exceeded)-(\w+)$/.exec(id);
  if (allocation) {
    const [, kind, type] = allocation;
    if (kind === "exceeded") {
      const m = /exceeded its target: (.+) of (.+)\.$/.exec(message);
      return m ? alerts.exceeded(name(type), serverMoney(m[1]), serverMoney(m[2])) : message;
    }
    const percent = /(\d+)%/.exec(message)?.[1];
    if (!percent) return message;
    if (kind === "at-risk") return alerts.atRisk(name(type), percent);
    return (message.includes("on pace") ? alerts.watchPace : alerts.watch)(name(type), percent);
  }
  if (id === "unmapped-spending" || id === "uncategorized-spending") {
    const m = /^(\d+) \w+ transactions? \((.+)\) aren't/.exec(message);
    const say = id === "unmapped-spending" ? alerts.unmapped : alerts.uncategorized;
    return m ? say(Number(m[1]), serverMoney(m[2])) : message;
  }
  if (id === "income-below-budget") {
    const m = /^Actual income \((.+)\) is (\d+)% below the budgeted (.+)\.$/.exec(message);
    return m ? alerts.income(serverMoney(m[1]), m[2], serverMoney(m[3])) : message;
  }
  return message;
}

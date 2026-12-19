import { localMidnightUtc, shiftDateKey, zonedDateKey } from "../report-period.ts";
import { parseInsightsQuery, PERIOD_PRESETS, resolveWindow } from "./insights-params.ts";
import type { InsightScope } from "./insights-math.ts";

/** Verify a ready-made window by its timestamps, not a client-controlled `custom` flag. */
export function isBasicInsightPeriod(scope: Pick<InsightScope, "from" | "to">, timezone: string, now = new Date()): boolean {
  const from = Date.parse(scope.from), to = Date.parse(scope.to);
  const today = zonedDateKey(now, timezone);
  const midnight = (key: string) => localMidnightUtc(key, timezone).getTime();
  const todayStart = midnight(today), tomorrow = midnight(shiftDateKey(today, 1));
  for (const preset of PERIOD_PRESETS) {
    if (preset.value === "custom") continue;
    const window = resolveWindow(parseInsightsQuery({ period: preset.value }, today), timezone);
    if (from === Date.parse(window.from) && to === Date.parse(window.to)) return true;
  }
  const [year, month, day] = today.split("-").map(Number);
  const monthKey = (back: number) => new Date(Date.UTC(year, month - 1 - back, 1)).toISOString().slice(0, 10);
  // Home displays today, month-to-date and rolling 1/3/6/12 calendar-month charts.
  if (to >= todayStart && to <= tomorrow) {
    const starts = [today, shiftDateKey(today,-6), shiftDateKey(today,-29), shiftDateKey(today,-89), `${year}-01-01`, ...[0,2,5,11].map(monthKey)];
    if (starts.some(key => from === midnight(key))) return true;
  }
  // Home compares the previous month's same day and time, clamped to month-end.
  const previousStart = monthKey(1);
  const previousMonthDays = new Date(Date.UTC(year, month - 1, 0)).getUTCDate();
  const previousDay = `${previousStart.slice(0,7)}-${String(Math.min(day,previousMonthDays)).padStart(2,"0")}`;
  return from === midnight(previousStart) && to >= midnight(previousDay) && to <= midnight(shiftDateKey(previousDay,1));
}

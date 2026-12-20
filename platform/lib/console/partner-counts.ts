// Anonymous offer counts (20270330000000): daily totals per offer and place, reported by the apps.
// No person, device or session sits behind a number, so there are no "unique users" here.

export type Totals = { views: number; opens: number; visits: number };
export type DayRow = Totals & { day: string };
export type PlacementRow = Totals & { placement: string };
export type OfferStats = {
  days: number;
  from: string;
  measurement_enabled: boolean;
  totals: Totals;
  all_time: Totals & { first_day: string | null; last_day: string | null };
  by_placement: PlacementRow[];
  by_day: DayRow[];
};

export const SURFACE_NAMES: Record<string, string> = {
  home: "Home",
  "pay-person": "Pay a person",
  "pay-merchant": "Pay a merchant",
  plan: "Plan",
  transactions: "Transactions",
  more: "More tab",
  offers: "Offers & partners list",
};
export const surfaceName = (id: string) => SURFACE_NAMES[id] ?? id;

export const PERIODS = [7, 30, 90] as const;
export function periodFrom(raw: string | undefined): number {
  const n = Number(raw);
  return (PERIODS as readonly number[]).includes(n) ? n : 30;
}

/** A share as a percentage with one decimal, or a dash when there is nothing to divide by. */
export function rate(part: number, whole: number): string {
  if (!Number.isFinite(part) || !Number.isFinite(whole) || whole <= 0 || part < 0) return "—";
  const pct = (part / whole) * 100;
  return `${pct >= 10 ? Math.round(pct) : Math.round(pct * 10) / 10}%`;
}

/** Every day of the period, oldest first, with zeros where the apps reported nothing. */
export function fillDays(from: string, days: number, rows: DayRow[]): DayRow[] {
  const byDay = new Map(rows.map((r) => [r.day, r]));
  const start = new Date(`${from}T00:00:00Z`);
  if (Number.isNaN(start.getTime()) || days < 1) return [];
  const out: DayRow[] = [];
  for (let i = 0; i < days; i++) {
    const d = new Date(start);
    d.setUTCDate(start.getUTCDate() + i);
    const key = d.toISOString().slice(0, 10);
    out.push(byDay.get(key) ?? { day: key, views: 0, opens: 0, visits: 0 });
  }
  return out;
}

const OTHER = "__other__";
/** Places under this many views are folded together for the partner, so a tiny number does not point at one person. */
export const PARTNER_MIN_VIEWS = 10;
export function placesForPartner(rows: PlacementRow[]): PlacementRow[] {
  const shown = rows.filter((r) => r.views >= PARTNER_MIN_VIEWS);
  const small = rows.filter((r) => r.views < PARTNER_MIN_VIEWS);
  if (!small.length) return shown;
  const other = small.reduce((a, r) => ({ placement: OTHER, views: a.views + r.views, opens: a.opens + r.opens, visits: a.visits + r.visits }), { placement: OTHER, views: 0, opens: 0, visits: 0 });
  return [...shown, other];
}

/** Plain text a partner can be sent: the period, the totals, the rates, and the split by place. */
export function partnerSummary(offer: { title: string; advertiser: string }, s: OfferStats): string {
  const lines = [
    `${offer.advertiser}: ${offer.title}`,
    `Last ${s.days} days (from ${s.from}), OneLedger app`,
    `Shown ${s.totals.views} · Opened ${s.totals.opens} (${rate(s.totals.opens, s.totals.views)}) · Tapped through to you ${s.totals.visits} (${rate(s.totals.visits, s.totals.views)} of views)`,
    ...placesForPartner(s.by_placement).map((p) => `  ${p.placement === OTHER ? "Other places" : surfaceName(p.placement)}: shown ${p.views}, opened ${p.opens}, tapped through ${p.visits}`),
    "Counts are anonymous totals reported by the app. They contain nothing about any person.",
  ];
  return lines.join("\n");
}

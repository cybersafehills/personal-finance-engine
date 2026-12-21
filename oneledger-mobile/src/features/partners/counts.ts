import { kigaliDateKey } from "@/lib/kigali-time";
import type { PlacementId } from "./model";

/**
 * Anonymous offer counts. The app adds up, per offer and per place, how many times an offer was shown,
 * opened and tapped through, and sends only those numbers. Nothing about the person, the device or the
 * session goes with them, and nothing is kept on the phone beyond the pending numbers.
 *
 * Counting runs only while the platform owner has switched it on (the feed's `measure` flag) and only
 * for real, owner-approved offers; design-preview examples are never counted.
 */
export type CountSurface = PlacementId | "offers";
export type CountKind = "view" | "open" | "visit";
export type CountRow = { offer: string; placement: CountSurface; views: number; opens: number; visits: number };
type Sender = (rows: CountRow[]) => Promise<void>;

/** The database refuses more than this per offer and place in one call, and more than 30 rows. */
export const CALL_LIMITS = { views: 20, opens: 5, visits: 5, rows: 30 } as const;
const FLUSH_AFTER_MS = 20_000;

/** `today` gives the Kigali calendar day, the same day the database files counts under. */
export function createOfferCounter(send: Sender, today: () => string = () => kigaliDateKey(new Date().toISOString())) {
  let enabled = false;
  const pending = new Map<string, CountRow>();
  const seen = new Set<string>();
  const lastSurface = new Map<string, CountSurface>();
  let timer: ReturnType<typeof setTimeout> | null = null;
  let seenDay = "";

  const schedule = () => { if (!timer) timer = setTimeout(() => { timer = null; void flush(); }, FLUSH_AFTER_MS); };

  function add(kind: CountKind, offer: string, placement: CountSurface) {
    // Fictional preview offers and OneLedger's own promotions ("house-") are never counted.
    if (!enabled || offer.startsWith("example-") || offer.startsWith("house-")) return;
    if (kind === "view") {
      // One view per offer and place per day while the app stays open, so a carousel coming round again is
      // not a new view. Nothing is stored on the phone, so reopening the app the same day can count again.
      const day = today();
      if (day !== seenDay) { seen.clear(); seenDay = day; }
      const key = `${offer}|${placement}`;
      if (seen.has(key)) return;
      seen.add(key);
    }
    const key = `${offer}|${placement}`;
    const row = pending.get(key) ?? { offer, placement, views: 0, opens: 0, visits: 0 };
    if (kind === "view") row.views += 1; else if (kind === "open") row.opens += 1; else row.visits += 1;
    pending.set(key, row);
    schedule();
  }

  /** Sends what is pending, within the database's limits. Anything over a limit is dropped, not carried over. */
  async function flush() {
    if (timer) { clearTimeout(timer); timer = null; }
    if (!pending.size) return;
    const rows = [...pending.values()].slice(0, CALL_LIMITS.rows).map(row => ({
      ...row,
      views: Math.min(row.views, CALL_LIMITS.views),
      opens: Math.min(row.opens, CALL_LIMITS.opens),
      visits: Math.min(row.visits, CALL_LIMITS.visits),
    }));
    pending.clear();
    if (!enabled) return;
    try { await send(rows); } catch { /* a lost count is fine; never retry or store it */ }
  }

  return {
    /** Follows the owner's switch. Turning it off drops anything not yet sent. */
    setEnabled(next: boolean) {
      if (next === enabled) return;
      enabled = next;
      if (!next) { pending.clear(); seen.clear(); lastSurface.clear(); if (timer) { clearTimeout(timer); timer = null; } }
    },
    isEnabled: () => enabled,
    view: (offer: string, placement: CountSurface) => add("view", offer, placement),
    open: (offer: string, placement: CountSurface) => { lastSurface.set(offer, placement); add("open", offer, placement); },
    /** A tap through to the brand counts against the place the offer was opened from. */
    visit: (offer: string) => add("visit", offer, lastSurface.get(offer) ?? "offers"),
    flush,
    pendingRows: () => [...pending.values()].map(row => ({ ...row })),
  };
}
export type OfferCounter = ReturnType<typeof createOfferCounter>;

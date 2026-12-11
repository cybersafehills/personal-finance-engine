import { intervalFor, priceRwf, type Interval, type PlanId } from "../../marketing/src/data/plans";

// What a marketing link tells us. It states intent, never a price or an entitlement:
// the plan and interval are checked against the catalogue and nothing else is trusted.

export type Attribution = {
  source?: string;
  medium?: string;
  campaign?: string;
  referral?: string;
  entry?: string;
};
export type Handoff = { selection: { plan: PlanId; interval: Interval } | null; attribution: Attribution };

const PLANS: readonly PlanId[] = ["personal", "vip", "business"];
const INTERVALS: readonly Interval[] = ["weekly", "monthly", "yearly"];
const TOKEN = /^[A-Za-z0-9_.-]{1,64}$/;
const token = (v: string | null | undefined) => (v && TOKEN.test(v) ? v : undefined);

/** Reads ?plan=&interval=&utm_*=&ref= from a URL or query string. Anything invalid is dropped. */
export function parseHandoff(urlOrQuery: string, entry?: string): Handoff {
  const query = urlOrQuery.includes("?") ? urlOrQuery.slice(urlOrQuery.indexOf("?") + 1) : urlOrQuery;
  const params = new URLSearchParams(query.split("#")[0]);
  const plan = params.get("plan");
  const wanted = params.get("interval");
  let selection: Handoff["selection"] = null;
  if (plan && (PLANS as readonly string[]).includes(plan)) {
    const planId = plan as PlanId;
    const interval = wanted && (INTERVALS as readonly string[]).includes(wanted) ? (wanted as Interval) : "monthly";
    // A combination the catalogue does not sell (Business weekly) falls back to monthly.
    selection = priceRwf(planId, interval) === null ? { plan: planId, interval: intervalFor(planId, interval) } : { plan: planId, interval };
  }
  const attribution: Attribution = {};
  const set = (key: keyof Attribution, value: string | undefined) => { if (value) attribution[key] = value; };
  set("source", token(params.get("utm_source")));
  set("medium", token(params.get("utm_medium")));
  set("campaign", token(params.get("utm_campaign")));
  set("referral", token(params.get("ref")));
  set("entry", token(entry));
  return { selection, attribution };
}

/** First touch is kept; a later touch only fills what is missing. */
export function mergeFirstTouch(kept: Attribution | undefined, incoming: Attribution): Attribution {
  return { ...incoming, ...(kept ?? {}) };
}

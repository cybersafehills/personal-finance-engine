import { FLOW_VERSION } from "./flow";

// Funnel events for the first-run flow. No analytics provider is wired into the codebase, so
// this is the single, redaction-first attach point (the same pattern as web/lib/onboarding
// /analytics.ts): events are validated against a closed list and carry only ids and coarse
// values, so the schema is testable whether or not a sink exists. UI events here describe
// what was shown or chosen. They are never evidence of a purchase, trial or activation:
// those are emitted server-side, from verified state, in a later phase.

export const GROWTH_EVENTS = [
  "onboarding_started", "onboarding_step_viewed", "onboarding_step_completed", "onboarding_step_skipped",
  "onboarding_resumed", "onboarding_completed",
  "recommendation_displayed", "recommended_plan_selected", "alternative_plan_selected",
  "paywall_viewed", "paywall_plan_selected", "paywall_interval_selected", "paywall_dismissed",
] as const;
export type GrowthEvent = (typeof GROWTH_EVENTS)[number];

export type GrowthProps = Partial<{
  step: string; plan: "personal" | "vip" | "business"; interval: "weekly" | "monthly" | "yearly";
  context: "onboarding" | "marketing" | "settings" | "upgrade"; platform: "ios" | "android" | "web";
  intent: string; source: "explicit" | "marketing" | "recommended";
}>;

const SHAPES: Record<keyof GrowthProps, readonly string[] | "id"> = {
  step: "id", intent: "id",
  plan: ["personal", "vip", "business"], interval: ["weekly", "monthly", "yearly"],
  context: ["onboarding", "marketing", "settings", "upgrade"], platform: ["ios", "android", "web"],
  source: ["explicit", "marketing", "recommended"],
};
const ID = /^[a-z_]{1,40}$/;

export type GrowthEnvelope = { event: GrowthEvent; flow: number; props: GrowthProps; eventId: string };

/** Returns null for an unknown event; unknown or malformed props are dropped, never forwarded. */
export function buildGrowthEvent(event: string, props: Record<string, unknown>, eventId: string): GrowthEnvelope | null {
  if (!(GROWTH_EVENTS as readonly string[]).includes(event)) return null;
  const clean: Record<string, string> = {};
  for (const [key, value] of Object.entries(props)) {
    const shape = (SHAPES as Record<string, readonly string[] | "id" | undefined>)[key];
    if (!shape || typeof value !== "string") continue;
    if (shape === "id" ? ID.test(value) : shape.includes(value)) clean[key] = value;
  }
  return { event: event as GrowthEvent, flow: FLOW_VERSION, props: clean as GrowthProps, eventId };
}

type Sink = (e: GrowthEnvelope) => void;
let sink: Sink | null = null;
const seen = new Set<string>();
export const setGrowthSink = (next: Sink | null) => { sink = next; seen.clear(); };

/** Never throws and never blocks the action that triggered it. The same eventId is sent once. */
export function trackGrowth(event: GrowthEvent, props: GrowthProps, eventId: string): void {
  try {
    if (!sink || seen.has(eventId)) return;
    const envelope = buildGrowthEvent(event, props, eventId);
    if (!envelope) return;
    seen.add(eventId);
    sink(envelope);
  } catch { /* measurement must never break the flow */ }
}

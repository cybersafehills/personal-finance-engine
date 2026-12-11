import { FLOW_VERSION } from "./flow";

// Redaction-first funnel schema. Optional first-party collection is attached by the
// pre-account queue and account-scoped telemetry runtime after explicit consent.
// UI events describe observed navigation and choices; they never prove a purchase,
// trial activation or financial record creation. Provider verification is separate.

export const GROWTH_EVENTS = [
  "app_opened", "onboarding_started", "onboarding_step_viewed", "onboarding_step_completed", "onboarding_step_skipped",
  "onboarding_resumed", "onboarding_completed",
  "experiment_exposed", "registration_started", "registration_completed", "verification_completed",
  "recommendation_displayed", "recommended_plan_selected", "alternative_plan_selected",
  "paywall_viewed", "paywall_plan_selected", "paywall_interval_selected", "paywall_dismissed",
] as const;
export type GrowthEvent = (typeof GROWTH_EVENTS)[number];

export type GrowthProps = Partial<{
  experiment: "paywall_intro"; variant: "control" | "value"; configuration: string;
  step: string; plan: "personal" | "vip" | "business"; interval: "weekly" | "monthly" | "yearly";
  context: "onboarding" | "marketing" | "settings" | "upgrade" | "limit" | "expired" | "reactivation" | "trial"; platform: "ios" | "android" | "web";
  intent: string; source: "explicit" | "marketing" | "recommended";
}>;

const SHAPES: Record<keyof GrowthProps, readonly string[] | "id"> = {
  step: "id", intent: "id", configuration: "id", experiment: ["paywall_intro"], variant: ["control", "value"],
  plan: ["personal", "vip", "business"], interval: ["weekly", "monthly", "yearly"],
  context: ["onboarding", "marketing", "settings", "upgrade", "limit", "expired", "reactivation", "trial"], platform: ["ios", "android", "web"],
  source: ["explicit", "marketing", "recommended"],
};
const ID = /^[a-z_][a-z0-9_]{0,39}$/;

export type GrowthEnvelope = { event: GrowthEvent; flow: number; props: GrowthProps; eventId: string };

/** Returns null for an unknown event; unknown or malformed props are dropped, never forwarded. */
export function buildGrowthEvent(event: string, props: Record<string, unknown>, eventId: string): GrowthEnvelope | null {
  if (typeof eventId !== "string" || !/^[A-Za-z0-9_.:-]{1,100}$/.test(eventId)) return null;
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
    if (seen.size > 500) seen.delete(seen.values().next().value!);
    sink(envelope);
  } catch { /* measurement must never break the flow */ }
}

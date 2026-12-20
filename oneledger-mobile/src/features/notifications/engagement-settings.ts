import { getMessages } from "@/i18n/messages";
import { supabase } from "@/api/supabase";

// User-level notification settings (tips, Fold, lock-screen privacy, quiet
// hours). The authoritative rules live in the database
// (get_my_notification_settings / set_my_notification_settings); this file is
// only parsing and the two RPC calls. Mirrors web/lib/notification-engagement.ts.

export type PushPrivacy = "private" | "standard" | "detailed";

export type EngagementSettings = {
  engagementEnabled: boolean;
  engagementPushEnabled: boolean;
  foldEnabled: boolean;
  pushPrivacy: PushPrivacy;
  quietHoursEnabled: boolean;
  quietStart: string;
  quietEnd: string;
  timezone: string;
};

export const DEFAULT_ENGAGEMENT_SETTINGS: EngagementSettings = {
  engagementEnabled: true,
  engagementPushEnabled: false,
  foldEnabled: true,
  pushPrivacy: "private",
  quietHoursEnabled: true,
  quietStart: "21:00",
  quietEnd: "07:00",
  timezone: "Africa/Kigali",
};

export const PRIVACY_ORDER: readonly PushPrivacy[] = ["private", "standard", "detailed"];

export const PRIVACY_LABEL: Record<PushPrivacy, string> = {
  get private() { return getMessages().insights.engagement.privacyLabel.private; },
  get standard() { return getMessages().insights.engagement.privacyLabel.standard; },
  get detailed() { return getMessages().insights.engagement.privacyLabel.detailed; },
};

export const PRIVACY_HINT: Record<PushPrivacy, string> = {
  get private() { return getMessages().insights.engagement.privacyHint.private; },
  get standard() { return getMessages().insights.engagement.privacyHint.standard; },
  get detailed() { return getMessages().insights.engagement.privacyHint.detailed; },
};

export function nextPrivacy(current: PushPrivacy): PushPrivacy {
  return PRIVACY_ORDER[(PRIVACY_ORDER.indexOf(current) + 1) % PRIVACY_ORDER.length];
}

function time(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback;
  const m = /^([01]\d|2[0-3]):([0-5]\d)/.exec(value.trim());
  return m ? `${m[1]}:${m[2]}` : fallback;
}

export function parseEngagementSettings(raw: unknown): EngagementSettings {
  const d = DEFAULT_ENGAGEMENT_SETTINGS;
  if (typeof raw !== "object" || raw === null) return d;
  const r = raw as Record<string, unknown>;
  const bool = (v: unknown, f: boolean) => (typeof v === "boolean" ? v : f);
  const privacy = r.push_privacy;
  return {
    engagementEnabled: bool(r.engagement_enabled, d.engagementEnabled),
    engagementPushEnabled: bool(r.engagement_push_enabled, d.engagementPushEnabled),
    foldEnabled: bool(r.fold_enabled, d.foldEnabled),
    pushPrivacy: privacy === "private" || privacy === "standard" || privacy === "detailed" ? privacy : d.pushPrivacy,
    quietHoursEnabled: bool(r.quiet_hours_enabled, d.quietHoursEnabled),
    quietStart: time(r.quiet_start, d.quietStart),
    quietEnd: time(r.quiet_end, d.quietEnd),
    timezone: typeof r.timezone === "string" && r.timezone ? r.timezone : d.timezone,
  };
}

export async function getEngagementSettings(): Promise<EngagementSettings> {
  if (!supabase) throw new Error("not configured");
  const { data, error } = await supabase.rpc("get_my_notification_settings");
  if (error) throw new Error(error.message);
  return parseEngagementSettings(data);
}

/** What the closed settings row says, so most people never need to open it. */
export function settingsSummary(s: EngagementSettings | null): string {
  const words = getMessages().insights.engagement;
  if (!s) return words.summaryNone;
  return words.summary(s.engagementEnabled, s.quietHoursEnabled ? { from: s.quietStart, to: s.quietEnd } : null);
}

/** "21:00" -> "22:00" (wraps at midnight). Quiet-hour times move in whole hours on mobile. */
export function nextHour(value: string): string {
  const h = Number.parseInt(value.slice(0, 2), 10);
  return `${String(((Number.isNaN(h) ? 0 : h) + 1) % 24).padStart(2, "0")}:00`;
}

/** The database refuses equal start/end; step past the other edge instead of failing. */
export function steppedQuietTime(value: string, other: string): string {
  const next = nextHour(value);
  return next === other.slice(0, 5) ? nextHour(next) : next;
}

export type EngagementPatch = Partial<{
  engagementEnabled: boolean;
  engagementPushEnabled: boolean;
  foldEnabled: boolean;
  pushPrivacy: PushPrivacy;
  quietHoursEnabled: boolean;
  quietStart: string;
  quietEnd: string;
}>;

export async function updateEngagementSettings(patch: EngagementPatch): Promise<EngagementSettings> {
  if (!supabase) throw new Error("not configured");
  const { data, error } = await supabase.rpc("set_my_notification_settings", {
    p_engagement_enabled: patch.engagementEnabled ?? null,
    p_engagement_push_enabled: patch.engagementPushEnabled ?? null,
    p_fold_enabled: patch.foldEnabled ?? null,
    p_push_privacy: patch.pushPrivacy ?? null,
    p_quiet_hours_enabled: patch.quietHoursEnabled ?? null,
    p_quiet_start: patch.quietStart ?? null,
    p_quiet_end: patch.quietEnd ?? null,
  });
  if (error) throw new Error(error.message);
  return parseEngagementSettings(data);
}

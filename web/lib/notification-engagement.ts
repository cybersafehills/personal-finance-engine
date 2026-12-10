// Pure helpers for the user-level notification settings (tips, Fold, lock-
// screen privacy, quiet hours). No framework imports so `deno test` covers
// them. The authoritative rules live in the database
// (set_my_notification_settings, supabase/migrations/20270207000000); this is
// only parsing and labels for the form.

export type PushPrivacy = "private" | "standard" | "detailed";

export type EngagementSettings = {
  engagementEnabled: boolean;
  engagementPushEnabled: boolean;
  foldEnabled: boolean;
  pushPrivacy: PushPrivacy;
  quietHoursEnabled: boolean;
  /** "HH:MM", 24-hour, in `timezone`. */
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

export const PUSH_PRIVACY_OPTIONS: ReadonlyArray<
  { value: PushPrivacy; label: string; description: string }
> = [
  {
    value: "private",
    label: "Private",
    description:
      "The lock screen says only that you have a notification. Open OneLedger to read it.",
  },
  {
    value: "standard",
    label: "Standard",
    description:
      "Shows the topic, but never amounts, balances or names for payments, budgets, goals or insights.",
  },
  {
    value: "detailed",
    label: "Detailed",
    description:
      "Shows the full text on the lock screen. Anyone who can see your phone can read it.",
  },
];

const TIME = /^([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/;

/** "21:00" or "21:00:00" -> "21:00"; anything else -> null. */
export function normaliseTime(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const m = TIME.exec(value.trim());
  return m ? `${m[1]}:${m[2]}` : null;
}

export function isPushPrivacy(value: unknown): value is PushPrivacy {
  return value === "private" || value === "standard" || value === "detailed";
}

/** Maps the get_my_notification_settings() payload, falling back per field. */
export function parseEngagementSettings(raw: unknown): EngagementSettings {
  const d = DEFAULT_ENGAGEMENT_SETTINGS;
  if (typeof raw !== "object" || raw === null) return d;
  const r = raw as Record<string, unknown>;
  const bool = (v: unknown, fallback: boolean) =>
    typeof v === "boolean" ? v : fallback;
  return {
    engagementEnabled: bool(r.engagement_enabled, d.engagementEnabled),
    engagementPushEnabled: bool(r.engagement_push_enabled, d.engagementPushEnabled),
    foldEnabled: bool(r.fold_enabled, d.foldEnabled),
    pushPrivacy: isPushPrivacy(r.push_privacy) ? r.push_privacy : d.pushPrivacy,
    quietHoursEnabled: bool(r.quiet_hours_enabled, d.quietHoursEnabled),
    quietStart: normaliseTime(r.quiet_start) ?? d.quietStart,
    quietEnd: normaliseTime(r.quiet_end) ?? d.quietEnd,
    timezone: typeof r.timezone === "string" && r.timezone ? r.timezone : d.timezone,
  };
}

/** Validates a quiet-hours edit before it is sent. */
export function validateQuietHours(
  start: string,
  end: string,
): { ok: true; start: string; end: string } | { ok: false; error: string } {
  const s = normaliseTime(start);
  const e = normaliseTime(end);
  if (!s || !e) return { ok: false, error: "Use a time like 21:00." };
  if (s === e) {
    return { ok: false, error: "Quiet hours need different start and end times." };
  }
  return { ok: true, start: s, end: e };
}

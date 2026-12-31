import { deviceStore } from "@/lib/device-store";

// A record, kept on this phone, that the person agreed to the Automatic
// Tracking notice before anything was connected or switched on: which wording
// they saw, in which language, and when. The notice is still shown every time
// a phone is connected; this never skips it.

/**
 * Raise this whenever the notice changes what it says is read, sent or kept
 * (`connect.connectPhone` intro, readsBody, sentBody, staysBody, turnOff).
 *
 * 1: MTN MoMo only (never recorded).
 * 2: mobile money, bank alerts and electricity token receipts; full text; sign-out stops it.
 */
export const TRACKING_NOTICE_VERSION = 2;

export type TrackingConsent = { version: number; language: string; acceptedAt: string };

const key = (userId: string) => `capture.consent.${userId}`;

/** Best effort: a phone that cannot store it must not block the person from continuing. */
export async function recordTrackingConsent(userId: string | null, language: string, now: Date = new Date()): Promise<void> {
  if (!userId) return;
  const consent: TrackingConsent = { version: TRACKING_NOTICE_VERSION, language, acceptedAt: now.toISOString() };
  try {
    await deviceStore.set(key(userId), JSON.stringify(consent));
  } catch {
    // Nothing to do: the agreement itself is the button press.
  }
}

export async function loadTrackingConsent(userId: string): Promise<TrackingConsent | null> {
  try {
    const raw = await deviceStore.get(key(userId));
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<TrackingConsent>;
    if (typeof value.version !== "number" || typeof value.acceptedAt !== "string") return null;
    return { version: value.version, language: typeof value.language === "string" ? value.language : "", acceptedAt: value.acceptedAt };
  } catch {
    return null;
  }
}

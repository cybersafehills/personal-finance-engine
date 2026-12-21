// In-app support: categories, labels and the input limits. These mirror the
// database rules (supabase/migrations/20270306000000_in_app_support.sql), which
// are the authority; the app only checks first so the person gets a message
// without a round trip.

export const SUPPORT_CATEGORY_VALUES = [
  "account_access", "security_concern", "transaction_import", "wallet_configuration", "payment_issue",
  "subscription_billing", "application_malfunction", "feature_assistance", "privacy_data", "other",
] as const;
import { getMessages } from "@/i18n/messages";

export type SupportCategory = (typeof SUPPORT_CATEGORY_VALUES)[number];

const words = () => getMessages().account.support;

/** The categories with their labels in the chosen language, read when drawn. */
export const supportCategories = (): { value: SupportCategory; label: string }[] =>
  SUPPORT_CATEGORY_VALUES.map((value) => ({ value, label: words().categories[value] }));
export type SupportStatus = "open" | "in_progress" | "waiting_for_you" | "resolved" | "closed";

export const SUBJECT_MIN = 3;
export const SUBJECT_MAX = 160;
export const BODY_MIN = 5;
export const BODY_MAX = 4000;

export const supportWarning = (): string => words().warning;

export function statusLabel(status: string): string {
  const labels = words().statuses;
  return Object.hasOwn(labels, status) ? labels[status as SupportStatus] : labels.open;
}

export function categoryLabel(value: string): string {
  const labels = words().categories;
  return Object.hasOwn(labels, value) ? labels[value as SupportCategory] : labels.other;
}

export function statusVariant(status: string): "neutral" | "attention" | "positive" {
  return status === "waiting_for_you" ? "attention" : status === "resolved" ? "positive" : "neutral";
}

const CONTROL = /[\u0001-\u0008\u000b\u000c\u000e-\u001f\u007f]/;

/** Trimmed text within [min, max] and free of control characters, else null. */
export function cleanText(value: string, min: number, max: number): string | null {
  const v = value.trim();
  return v.length >= min && v.length <= max && !CONTROL.test(v) ? v : null;
}

export type NewRequestDraft = { category: SupportCategory | null; subject: string; body: string };

/** The first thing wrong with a draft, in plain words, or null when it can be sent. */
export function draftProblem(d: NewRequestDraft): string | null {
  if (!d.category) return words().chooseCategory;
  if (!cleanText(d.subject, SUBJECT_MIN, SUBJECT_MAX)) return words().subjectLength(SUBJECT_MIN, SUBJECT_MAX);
  if (!cleanText(d.body, BODY_MIN, BODY_MAX)) return words().bodyLength(BODY_MIN, BODY_MAX);
  return null;
}

/** What the person chose to attach. Shown to them before sending, exactly as stored. */
export type SupportContext = { platform: "ios" | "android" | "web"; app_version: string; screen: string };

export function describeContext(c: SupportContext): string {
  const os = c.platform === "ios" ? "iPhone" : c.platform === "android" ? "Android" : words().web;
  return words().context(os, c.app_version, c.screen);
}

/** Fingerprint of what is being sent, so an edited message never reuses an old retry key. */
export function draftFingerprint(d: NewRequestDraft, withContext: boolean): string {
  return JSON.stringify([d.category, d.subject.trim(), d.body.trim(), withContext]);
}

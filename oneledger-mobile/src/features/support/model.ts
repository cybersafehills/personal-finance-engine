// In-app support: categories, labels and the input limits. These mirror the
// database rules (supabase/migrations/20270306000000_in_app_support.sql), which
// are the authority; the app only checks first so the person gets a message
// without a round trip.

export const SUPPORT_CATEGORIES = [
  { value: "account_access", label: "Sign-in or recovery" },
  { value: "security_concern", label: "A security concern" },
  { value: "transaction_import", label: "Transactions and imports" },
  { value: "wallet_configuration", label: "Accounts, wallets, budgets" },
  { value: "payment_issue", label: "Payments and transfers" },
  { value: "subscription_billing", label: "Subscription or billing" },
  { value: "application_malfunction", label: "Something isn't working" },
  { value: "feature_assistance", label: "A question or feedback" },
  { value: "privacy_data", label: "My data or account deletion" },
  { value: "other", label: "Something else" },
] as const;

export type SupportCategory = (typeof SUPPORT_CATEGORIES)[number]["value"];
export type SupportStatus = "open" | "in_progress" | "waiting_for_you" | "resolved" | "closed";

export const SUBJECT_MIN = 3;
export const SUBJECT_MAX = 160;
export const BODY_MIN = 5;
export const BODY_MAX = 4000;

export const SUPPORT_WARNING =
  "Please don't include passwords, PINs, verification codes, or full card or account numbers. Support will never ask for them. Anything else you write is visible to OneLedger Support staff.";

const STATUS_LABELS: Record<SupportStatus, string> = {
  open: "Open",
  in_progress: "In progress",
  waiting_for_you: "Waiting for you",
  resolved: "Resolved",
  closed: "Closed",
};

export function statusLabel(status: string): string {
  return STATUS_LABELS[status as SupportStatus] ?? "Open";
}

export function categoryLabel(value: string): string {
  return SUPPORT_CATEGORIES.find((c) => c.value === value)?.label ?? "Something else";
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
  if (!d.category) return "Choose what this is about.";
  if (!cleanText(d.subject, SUBJECT_MIN, SUBJECT_MAX)) return `Write a subject of ${SUBJECT_MIN} to ${SUBJECT_MAX} characters.`;
  if (!cleanText(d.body, BODY_MIN, BODY_MAX)) return `Write a message of ${BODY_MIN} to ${BODY_MAX} characters.`;
  return null;
}

/** What the person chose to attach. Shown to them before sending, exactly as stored. */
export type SupportContext = { platform: "ios" | "android" | "web"; app_version: string; screen: string };

export function describeContext(c: SupportContext): string {
  const os = c.platform === "ios" ? "iPhone" : c.platform === "android" ? "Android" : "Web";
  return `${os} · app version ${c.app_version} · screen: ${c.screen}`;
}

/** Fingerprint of what is being sent, so an edited message never reuses an old retry key. */
export function draftFingerprint(d: NewRequestDraft, withContext: boolean): string {
  return JSON.stringify([d.category, d.subject.trim(), d.body.trim(), withContext]);
}

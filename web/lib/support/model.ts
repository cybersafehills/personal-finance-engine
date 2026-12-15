// In-app support: the pieces shared by the website and the mobile API.
// Pure (no server imports) so they can be tested directly. The database is the
// authority for every rule here (see 20270306000000_in_app_support.sql); this
// file only mirrors the limits so the person gets a message before a round trip.

export const SUPPORT_CATEGORIES = [
  { value: "account_access", label: "Sign-in, verification or recovery" },
  { value: "security_concern", label: "A security concern" },
  { value: "transaction_import", label: "Transactions and imports" },
  { value: "wallet_configuration", label: "Accounts, wallets and budgets" },
  { value: "payment_issue", label: "Payments and transfers" },
  { value: "subscription_billing", label: "Subscription, billing or access" },
  { value: "application_malfunction", label: "Something is not working" },
  { value: "feature_assistance", label: "How do I…? / feedback" },
  { value: "privacy_data", label: "My data, export or account deletion" },
  { value: "other", label: "Something else about OneLedger" },
] as const;

export type SupportCategory = (typeof SUPPORT_CATEGORIES)[number]["value"];
export const SUPPORT_CATEGORY_VALUES: readonly string[] = SUPPORT_CATEGORIES.map((c) => c.value);

export const SUBJECT_MIN = 3;
export const SUBJECT_MAX = 160;
export const BODY_MIN = 5;
export const REPLY_MIN = 1;
export const BODY_MAX = 4000;

export type CustomerStatus = "open" | "in_progress" | "waiting_for_you" | "resolved" | "closed";

export const STATUS_LABELS: Record<CustomerStatus, string> = {
  open: "Open",
  in_progress: "In progress",
  waiting_for_you: "Waiting for you",
  resolved: "Resolved",
  closed: "Closed",
};

export function statusLabel(status: string): string {
  return STATUS_LABELS[status as CustomerStatus] ?? "Open";
}

export function categoryLabel(value: string): string {
  return SUPPORT_CATEGORIES.find((c) => c.value === value)?.label ?? "Other";
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

// Same rule as the database: no control characters except tab/newline/CR.
const CONTROL = /[\u0001-\u0008\u000b\u000c\u000e-\u001f\u007f]/;

export function cleanText(value: unknown, min: number, max: number): string | null {
  if (typeof value !== "string") return null;
  const v = value.trim();
  if (v.length < min || v.length > max || CONTROL.test(v)) return null;
  return v;
}

/** Context the person chose to attach. Three short fields, nothing else. */
export type SupportContext = { platform?: "ios" | "android" | "web"; app_version?: string; screen?: string };

export function cleanContext(value: unknown): SupportContext | null | "invalid" {
  if (value === undefined || value === null) return null;
  if (typeof value !== "object" || Array.isArray(value)) return "invalid";
  const out: SupportContext = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (k !== "platform" && k !== "app_version" && k !== "screen") return "invalid";
    if (typeof v !== "string" || v.length > 40 || !/^[A-Za-z0-9 ._/()-]*$/.test(v)) return "invalid";
    if (k === "platform") {
      if (v !== "ios" && v !== "android" && v !== "web") return "invalid";
      out.platform = v;
    } else out[k] = v;
  }
  return Object.keys(out).length ? out : null;
}

export type NewRequestInput = { clientToken: string; category: SupportCategory; subject: string; body: string; context: SupportContext | null };

export function parseNewRequest(raw: unknown): NewRequestInput | { error: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { error: "invalid_request" };
  const r = raw as Record<string, unknown>;
  if (!isUuid(r.clientToken)) return { error: "invalid_request" };
  if (typeof r.category !== "string" || !SUPPORT_CATEGORY_VALUES.includes(r.category)) return { error: "invalid_category" };
  const subject = cleanText(r.subject, SUBJECT_MIN, SUBJECT_MAX);
  if (!subject) return { error: "invalid_subject" };
  const body = cleanText(r.body, BODY_MIN, BODY_MAX);
  if (!body) return { error: "invalid_body" };
  const context = cleanContext(r.context);
  if (context === "invalid") return { error: "invalid_context" };
  return { clientToken: r.clientToken, category: r.category as SupportCategory, subject, body, context };
}

export type ReplyInput = { clientToken: string; body: string };
export function parseReply(raw: unknown): ReplyInput | { error: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { error: "invalid_request" };
  const r = raw as Record<string, unknown>;
  if (!isUuid(r.clientToken)) return { error: "invalid_request" };
  const body = cleanText(r.body, REPLY_MIN, BODY_MAX);
  if (!body) return { error: "invalid_body" };
  return { clientToken: r.clientToken, body };
}

export type SupportFailure = { status: 400 | 404 | 409 | 422 | 429 | 503; code: string; message: string };

const FAILURES: Record<string, SupportFailure> = {
  rate_limited: { status: 429, code: "rate_limited", message: "You have sent a lot of messages recently. Please wait for support to reply, or try again later." },
  too_many_open: { status: 429, code: "too_many_open", message: "You have several open requests already. Please wait for a reply before opening another." },
  request_closed: { status: 409, code: "request_closed", message: "This request is resolved. Reopen it if you still need help." },
  cannot_reopen: { status: 409, code: "cannot_reopen", message: "This request can no longer be reopened. Please start a new request." },
  not_found: { status: 404, code: "not_found", message: "That request was not found." },
  invalid_category: { status: 422, code: "invalid_category", message: "Choose a topic for your request." },
  invalid_subject: { status: 422, code: "invalid_subject", message: `Write a subject of ${SUBJECT_MIN} to ${SUBJECT_MAX} characters.` },
  invalid_body: { status: 422, code: "invalid_body", message: `Write a message of up to ${BODY_MAX} characters.` },
  invalid_context: { status: 422, code: "invalid_context", message: "The details you chose to attach could not be used." },
  support_disabled: { status: 404, code: "unavailable", message: "Support is not available right now." },
  invalid_token: { status: 400, code: "invalid_request", message: "That could not be sent. Please try again." },
  invalid_request: { status: 400, code: "invalid_request", message: "That could not be sent. Please try again." },
};

/**
 * Map a database error to something safe to show. Raw database text is never
 * returned. Unknown errors are a generic temporary failure.
 */
export function supportFailure(error: { message?: string; code?: string } | string | null | undefined): SupportFailure {
  const text = typeof error === "string" ? error : (error?.message ?? "");
  for (const key of Object.keys(FAILURES)) {
    if (text.includes(key)) return FAILURES[key];
  }
  return { status: 503, code: "unavailable", message: "Support is unavailable right now. Please try again shortly." };
}

export function failureForCode(code: string): SupportFailure {
  return FAILURES[code] ?? FAILURES.invalid_request;
}

/** Customer-facing name of the service. One place to change. */
export const SUPPORT_BRAND = "OneLedger Support";

export const SUPPORT_WARNING =
  "Please don’t include passwords, PINs, verification codes, full card or account numbers, or anything else you wouldn’t want a support agent to read. Support will never ask for them.";

/** Pass process.env.SUPPORT_ENABLED. Dark unless exactly "true". */
export function supportEnabled(env: string | undefined): boolean {
  return env === "true";
}

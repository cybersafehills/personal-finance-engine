import { cleanAmountText, formatMoney, toMinorUnits, type SupportedCurrency } from "@/lib/money";

import type { PaymentRequest, RequestStatus } from "./types";
import { getMessages } from "@/i18n/messages";

// Input helpers for creating a payment request. The server (and database)
// re-validate everything; this is for early, friendly feedback only.

export const EXPIRY_CHOICES = ([24, 72, 168, 720, 2160] as const).map((hours) => ({
  hours,
  // Read when drawn, so it follows the chosen language.
  get label() {
    return getMessages().pay.requests.expiry[hours];
  },
}));

export const CURRENCIES: readonly SupportedCurrency[] = ["RWF", "USD", "EUR"];

/** Typed amount -> minor units, or null when not a positive plain decimal. */
export function parseAmount(text: string, currency: SupportedCurrency): bigint | null {
  const cleaned = cleanAmountText(text);
  if (!/^\d+(\.\d+)?$/.test(cleaned)) return null;
  try {
    const v = toMinorUnits(cleaned, currency);
    return v > BigInt(0) ? v : null;
  } catch {
    return null;
  }
}

/** Rwandan mobile number in any common format -> 2507XXXXXXXX, else null. Same rule as the server. */
export function normalizeMsisdn(raw: string): string | null {
  if (raw.includes("*")) return null;
  const v = raw.replace(/[^0-9]/g, "");
  if (/^2507[0-9]{8}$/.test(v)) return v;
  if (/^002507[0-9]{8}$/.test(v)) return v.slice(2);
  if (/^07[0-9]{8}$/.test(v)) return `250${v.slice(1)}`;
  if (/^7[0-9]{8}$/.test(v)) return `250${v}`;
  return null;
}

export type CreateInput = {
  amountText: string;
  openAmount?: boolean;
  currency: SupportedCurrency;
  destinationType: "momo_phone" | "merchant_code";
  destination: string;
  name: string;
  reference: string;
  description?: string;
  expiresInHours: number;
};

export type FieldErrors = Partial<Record<"amount" | "destination" | "name" | "reference" | "description", string>>;

const CONTROL = /[\u0000-\u001f\u007f-\u009f]/;

export function validateInput(i: CreateInput): FieldErrors {
  const e: FieldErrors = {};
  if (!i.openAmount && parseAmount(i.amountText, i.currency) === null) e.amount = getMessages().pay.requests.amountPositive;
  const ok = i.destinationType === "momo_phone" ? normalizeMsisdn(i.destination) !== null : /^[0-9]{4,8}$/.test(i.destination.trim());
  if (!ok) {
    e.destination =
      i.destinationType === "momo_phone"
        ? getMessages().pay.requests.badMobile
        : getMessages().pay.requests.badMerchant;
  }
  const name = i.name.trim();
  if (name.length < 1 || name.length > 80 || CONTROL.test(name)) e.name = getMessages().pay.requests.needName;
  if (i.reference.trim().length > 64 || CONTROL.test(i.reference)) e.reference = getMessages().pay.requests.longReference;
  if ((i.description ?? "").trim().length > 280 || CONTROL.test(i.description ?? "")) e.description = getMessages().pay.requests.longDescription;
  return e;
}

/** The exact JSON the server expects (amount as a digit string, never a float). */
export function buildCreateBody(i: CreateInput, idempotencyKey: string): Record<string, unknown> | null {
  const amount = i.openAmount ? null : parseAmount(i.amountText, i.currency);
  if (amount === null && !i.openAmount) return null;
  return {
    amount_minor: amount?.toString() ?? null,
    ...(i.openAmount ? { open_amount: true } : {}),
    currency: i.currency,
    destination_type: i.destinationType,
    destination_value: i.destination.trim(),
    recipient_display: i.name.trim(),
    reference: i.reference.trim() === "" ? null : i.reference.trim(),
    ...(i.description?.trim() ? { description: i.description.trim() } : {}),
    expires_in_hours: i.expiresInHours,
    idempotency_key: idempotencyKey,
  };
}

/** A fresh idempotency key: 32 hex characters. */
export function newIdempotencyKey(random: (n: number) => Uint8Array): string {
  return Array.from(random(16), (b) => b.toString(16).padStart(2, "0")).join("");
}

// ---------------------------- presentation ----------------------------

export function statusBadge(status: RequestStatus): { label: string; variant: "neutral" | "attention" | "positive" | "accent" } {
  const words = getMessages().pay.requests.badge;
  switch (status) {
    case "open":
      return { label: words.open, variant: "accent" };
    case "expired":
      return { label: words.expired, variant: "neutral" };
    case "cancelled":
      return { label: words.cancelled, variant: "neutral" };
    case "marked_paid_by_owner":
      return { label: words.marked, variant: "attention" };
    case "matched":
      return { label: words.matched, variant: "positive" };
  }
}

/** "+250 793 000 439" for a stored number; merchant codes unchanged. */
export function destinationText(r: Pick<PaymentRequest, "destinationType" | "destinationValue">): string {
  if (r.destinationType !== "momo_phone") return r.destinationValue;
  const n = r.destinationValue;
  return /^2507[0-9]{8}$/.test(n) ? `+${n.slice(0, 3)} ${n.slice(3, 6)} ${n.slice(6, 9)} ${n.slice(9)}` : n;
}

/** The text sent with the link. Claims nothing about verification or payment. */
export function shareMessage(o: { amountText: string; name: string; url: string }): string {
  return getMessages().pay.requests.shareMessage(o.amountText, o.name, o.url);
}

/** Only a link of exactly this shape may be shared: https, our host, /r/<64 hex>. */
export function isShareableLink(url: unknown): url is string {
  return typeof url === "string" && /^https:\/\/[A-Za-z0-9.-]+(?::\d+)?\/r\/[0-9a-f]{64}$/.test(url);
}

type ErrorWords = keyof ReturnType<typeof getMessages>["pay"]["requests"]["errors"];
const ERRORS: readonly (readonly [RegExp, ErrorWords])[] = [
  [/rate_limited/, "rateLimited"],
  [/too_many_open_requests/, "tooMany"],
  [/payment_request_expired/, "expired"],
  [/invalid_state_transition/, "locked"],
  [/transaction_does_not_match/, "mismatch"],
  [/transaction_already_linked/, "linked"],
  [/not_found/, "notFound"],
];

/** A fixed sentence for each database refusal; never raw text. */
export function friendlyRequestError(raw: string | null | undefined): string {
  const s = raw ?? "";
  const words = getMessages().pay.requests;
  for (const [re, key] of ERRORS) if (re.test(s)) return words.errors[key];
  return words.generic;
}

/** Open amounts are never formatted as zero. */
export function requestAmountText(amount: bigint | null, currency: SupportedCurrency): string {
  return amount === null ? getMessages().pay.requests.payerChoosesAmount(currency) : formatMoney(amount, currency);
}

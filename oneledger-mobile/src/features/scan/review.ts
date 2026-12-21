import type { ScanModel } from "./types";
import { getMessages } from "@/i18n/messages";
import { getLocale } from "@/i18n/store";
import { cleanAmountText, localizeAmount } from "@/lib/money";

// Display rules for a classified scan, mirroring the web's review
// (web/components/pay/ScanToPay.tsx and web/lib/ussd/messages.ts). Pure.

// Words are read when used, so they follow the chosen language.
function translated<K extends string>(keys: readonly K[], word: (key: K) => string): Record<K, string> {
  const table = {} as Record<K, string>;
  for (const key of keys) Object.defineProperty(table, key, { enumerable: true, get: () => word(key) });
  return table;
}

export const CLASS_LABELS: Record<ScanModel["class"], string> = translated(
  ["verified_ussd", "provider_link", "oneledger_payment"],
  (key) => getMessages().pay.scan.classes[key],
);

export const REASON_MESSAGES: Record<string, string> = translated(
  [
    "empty", "too_long", "control_chars", "deceptive_unicode", "unsafe_scheme", "embedded_credentials", "unknown_scheme",
    "malformed_ussd", "unknown_ussd", "provider_not_allowlisted", "lookalike_host", "oneledger_schema", "oneledger_expired",
    "oneledger_replay", "amount_invalid", "currency_invalid", "emv_unsupported", "emv_malformed", "multiple_codes",
    "not_recognised", "needs_connection",
  ] as const,
  (key) => getMessages().pay.scan.reasons[key],
);

export const fallbackReason = (): string => getMessages().pay.scan.fallbackReason;

export type ReviewRow = { label: string; value: string };

export type ScanReview = {
  rows: ReviewRow[];
  /** A verified USSD code with no amount: a menu or balance check, not a payment. */
  isMenu: boolean;
  /** Can be continued here: verified USSD, or a OneLedger merchant code in RWF. */
  isActionable: boolean;
  /** A OneLedger code with no amount: the user types it. */
  needsAmount: boolean;
  /** Why it can't be continued here, when it can't. */
  blocked: "currency" | "route" | null;
  notices: string[];
};

export function formatScanAmount(amount: { minor: number; currency: string }): string {
  // Only whole-unit currencies (RWF) reach the app's hand-off; others are shown as given.
  const figure = localizeAmount(amount.minor.toLocaleString("en-US"));
  return getLocale() === "fr" ? `${figure}\u00a0${amount.currency}` : `${amount.currency} ${figure}`;
}

export function describeScan(model: ScanModel): ScanReview {
  const route = model.route;
  const isUssd = route.kind === "ussd" && route.literal != null;
  const isOneLedger = route.kind === "oneledger";
  const currency = route.kind === "oneledger" ? route.currency : null;
  const dial = route.kind === "ussd" ? route.literal : null;
  const isMenu = isUssd && !model.amount;
  const isActionable = isUssd || (isOneLedger && currency === "RWF");
  const needsAmount = isOneLedger && model.amountEditable;

  const words = getMessages().pay.scan;
  const rows: ReviewRow[] = [{ label: words.rows.opens, value: CLASS_LABELS[model.class] }];
  if (model.providerLabel) rows.push({ label: words.rows.provider, value: model.providerLabel });
  if (model.recipientMasked) rows.push({ label: words.rows.pays, value: model.recipientMasked });
  if (model.amount) rows.push({ label: words.rows.amount, value: formatScanAmount(model.amount) });
  if (model.reference) rows.push({ label: words.rows.reference, value: model.reference });
  if (dial) rows.push({ label: words.rows.code, value: dial });

  const notices: string[] = [];
  if (model.warnings.includes("merchant_unverified")) {
    notices.push(words.merchantUnverified);
  }
  if (model.warnings.includes("ussd_not_officially_verified")) {
    notices.push(words.notOfficial);
  }
  if (isMenu) notices.push(words.menuOnly);

  const blocked = isActionable ? null : isOneLedger && currency !== "RWF" ? "currency" : "route";
  return { rows, isMenu, isActionable, needsAmount, blocked, notices };
}

export type AmountCheck =
  | { ok: true; minor: number }
  | { ok: false; reason: "required" | "not_a_number" | "not_positive" | "too_large" };

export const AMOUNT_ERRORS: Record<Exclude<AmountCheck, { ok: true }>["reason"], string> = translated(
  ["required", "not_a_number", "not_positive", "too_large"],
  (key) => getMessages().pay.scan.amountErrors[key],
);

/** A whole-RWF amount typed by the user ("5,000" or "5 000"). RWF has no decimals. */
export function parseUserAmount(text: string): AmountCheck {
  const cleaned = cleanAmountText(text);
  if (cleaned === "") return { ok: false, reason: "required" };
  if (!/^\d+$/.test(cleaned)) return { ok: false, reason: "not_a_number" };
  const n = Number(cleaned);
  if (n <= 0) return { ok: false, reason: "not_positive" };
  if (n >= 1_000_000_000_000 || !Number.isSafeInteger(n)) return { ok: false, reason: "too_large" };
  return { ok: true, minor: n };
}

/** The string to show or copy for a prepared route: `tel:*182*...%23` → `*182*...#`. */
export function dialFromTel(telHref: string): string {
  return telHref.replace(/^tel:/i, "").replace(/%23/g, "#");
}

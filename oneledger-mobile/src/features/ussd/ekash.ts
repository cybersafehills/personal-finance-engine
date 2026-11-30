import { normalizeRwandaMsisdn } from "../pay/target";
import { buildTelHref, fillUssdTemplate, type ParamSpec } from "./capability";

// MTN eKash has a distinct mobile-wallet branch (option 4), supplied by the
// product owner. Bank IDs keep their separate directory route. These helpers
// only build the hand-off; the person approves in their provider's own menu.

export const EKASH_WALLET_TEMPLATE = "*182*1*2*4*{receiver}*{amount}#";

export const EKASH_TEMPLATE = "*182*1*2*{receiver}*{amount}#";

const SPECS: ParamSpec[] = [
  { key: "amount", kind: "amount", required: true },
];

export type EkashCode = { ok: true; display: string; telHref: string } | { ok: false; error: string };

/** Preserve bank IDs, including leading zeroes and separators; never let an ID rewrite a USSD path. */
export function normalizeAccountReference(value: string): string | null {
  const ref = value.trim().replace(/\s+/g, "");
  return /^[A-Za-z0-9][A-Za-z0-9./_-]{2,63}$/.test(ref) && /[A-Za-z0-9]$/.test(ref) ? ref : null;
}

export function buildEkashCode(receiver: string, amount: string, kind: "auto" | "phone" | "account" = "auto"): EkashCode {
  if (/[*#{}]/.test(receiver)) return { ok: false, error: "Enter a phone or account number without * or #." };
  const phone = kind === "account" ? null : normalizeRwandaMsisdn(receiver);
  if (kind === "phone" && !phone) return { ok: false, error: "Enter a Rwandan mobile number." };
  const normalized = phone ? `0${phone.slice(3)}` : normalizeAccountReference(receiver);
  if (!normalized) return { ok: false, error: "Enter the phone or account number using letters, digits, dots, dashes, underscores or slashes. Do not include * or #." };
  // This route supports account formats beyond the directory's generic account_reference rule.
  const filled = fillUssdTemplate((phone ? EKASH_WALLET_TEMPLATE : EKASH_TEMPLATE).replace("{receiver}", normalized), { amount: amount.trim() }, SPECS);
  return filled.ok ? { ok: true, display: filled.display, telHref: buildTelHref(filled.dial) } : { ok: false, error: filled.error };
}

/** What gets shared or copied: the code, and the user's own reference when they typed one. */
export function ekashShareText(code: string, reference: string): string {
  const ref = reference.trim();
  return ref ? `${code}\nReference: ${ref}` : code;
}

// The eKash transfer code, ported from the mobile app. eKash is the national
// network linking Mobile Money wallets and banks, so one code reaches a phone
// number or a bank account. The template is published from App content in the
// platform console (lib/app-content.ts), never kept in this file. Nothing here sends money: it builds the
// text the person's own dialer shows, and they approve it with their own PIN.

import { buildTelHref, fillUssdTemplate, type ParamSpec } from "../ussd/capability.ts";

/** MTN's directory entry: whether eKash is on, and its caution. */
export const EKASH_CODE_SLUG = "ekash-mtn-send";

const AMOUNT_SPEC: ParamSpec[] = [{ key: "amount", kind: "amount", required: true }];

export type EkashCode =
  | { ok: true; display: string; telHref: string }
  | { ok: false; error: string };

/** Keeps bank IDs as written (leading zeroes, separators); an ID can never rewrite the code. */
export function normalizeAccountReference(value: string): string | null {
  const ref = value.trim().replace(/\s+/g, "");
  return /^[A-Za-z0-9][A-Za-z0-9./_-]{2,63}$/.test(ref) && /[A-Za-z0-9]$/.test(ref)
    ? ref
    : null;
}

export function buildEkashCode(template: string, receiver: string, amount: string): EkashCode {
  const normalized = normalizeAccountReference(receiver);
  if (!normalized) {
    return {
      ok: false,
      error:
        "Enter the phone or account number using letters, digits, dots, dashes, underscores or slashes. Do not include * or #.",
    };
  }
  if (!template.includes("{receiver}") || !template.includes("{amount}")) {
    return { ok: false, error: "The eKash code can't be built right now." };
  }
  // The receiver is checked above: bank formats go beyond the directory's generic rule.
  const filled = fillUssdTemplate(
    template.replace("{receiver}", normalized),
    { amount: amount.trim() },
    AMOUNT_SPEC,
  );
  return filled.ok
    ? { ok: true, display: filled.display, telHref: buildTelHref(filled.dial) }
    : { ok: false, error: filled.error };
}

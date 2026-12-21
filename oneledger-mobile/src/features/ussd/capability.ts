// USSD template filling for the directory, ported from the web's
// web/lib/ussd/capability.ts (same rules, same messages) so a code filled in the
// app is the one the web would build. Pure apart from the words of its messages.
//
// Hard rules: a filled value may never contain `*`, `#`, whitespace or braces
// (that would let a field rewrite the USSD path); a `tel:` route encodes `#` as
// %23. Nothing here dials anything or appends a PIN.

import { getMessages } from "@/i18n/messages";

export type ParamKind =
  | "phone"
  | "amount"
  | "meter_number"
  | "billing_id"
  | "merchant_code"
  | "account_reference"
  | "national_id"
  | "reference"
  | "text";

export type ParamSpec = {
  key: string;
  kind: ParamKind;
  required: boolean;
  formatRegex?: string | null;
  minLength?: number | null;
  maxLength?: number | null;
};

export type FillResult = { ok: true; display: string; dial: string } | { ok: false; error: string };

const PLACEHOLDER_RE = /\{([a-z0-9_]+)\}/gi;

const DEFAULT_KIND_RULES: Record<ParamKind, RegExp> = {
  phone: /^\+?\d{7,15}$/,
  amount: /^[1-9]\d{0,8}$/,
  meter_number: /^\d{6,20}$/,
  billing_id: /^[A-Za-z0-9-]{3,40}$/,
  merchant_code: /^\d{3,12}$/,
  account_reference: /^[A-Za-z0-9-]{3,40}$/,
  national_id: /^\d{10,20}$/,
  reference: /^[A-Za-z0-9-]{1,40}$/,
  text: /^[A-Za-z0-9 .,'-]{1,60}$/,
};

export function fillUssdTemplate(template: string, params: Record<string, string>, schema: ParamSpec[]): FillResult {
  const words = getMessages().connect.ussd;
  const specByKey = new Map(schema.map((s) => [s.key, s]));
  const seen = new Set<string>();
  let failure: string | null = null;

  const filled = template.replace(PLACEHOLDER_RE, (_match, rawKey: string) => {
    const key = rawKey.toLowerCase();
    seen.add(key);
    const spec = specByKey.get(key);
    if (!spec) {
      failure ??= words.unknownField(key);
      return "";
    }
    const raw = (params[key] ?? "").trim();
    if (!raw) {
      if (spec.required) failure ??= words.enter[spec.kind] ?? words.enter.text;
      return "";
    }
    if (/[*#\s{}]/.test(raw)) {
      failure ??= words.badCharacters[spec.kind];
      return "";
    }
    const rule = DEFAULT_KIND_RULES[spec.kind];
    let ok = rule.test(raw);
    let hint: string = words.hints[spec.kind];
    if (ok && spec.formatRegex) {
      try {
        ok = new RegExp(spec.formatRegex).test(raw);
        hint = words.expectedFormat;
      } catch {
        // A bad stored regex must never block the user.
        ok = true;
      }
    }
    if (ok && spec.minLength != null && raw.length < spec.minLength) ok = false;
    if (ok && spec.maxLength != null && raw.length > spec.maxLength) ok = false;
    if (!ok) {
      failure ??= words.shouldBe[spec.kind](hint);
      return "";
    }
    return raw;
  });

  if (failure) return { ok: false, error: failure };
  for (const spec of schema) {
    if (spec.required && !seen.has(spec.key)) {
      return { ok: false, error: words.missingField(spec.key) };
    }
  }
  return { ok: true, display: filled, dial: filled };
}

/** The `tel:` href for a fully filled USSD string: `#` as %23, `*` and digits literal. */
export function buildTelHref(filledUssd: string): string {
  return "tel:" + filledUssd.replace(/#/g, "%23");
}

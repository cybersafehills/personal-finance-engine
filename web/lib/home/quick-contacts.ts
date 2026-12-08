// Home's Quick transfer: people and merchants that can be paid again in one tap.
// Mirrors the mobile app (oneledger-mobile/src/features/pay/quick-contacts.ts).
// PURE, so it is unit-tested with `deno test`.
//
// A tile never carries a phone number in its link. It points at a saved
// recipient or at one of the user's own past payments, and the payment page
// looks the number up again under RLS, so a link can't invent a payee.

import { formatLocalMsisdn, normalizeRwandaMsisdn } from "../pay/phone.ts";

export type QuickContactKind = "pay_person" | "pay_merchant";

export type QuickContact = {
  key: string;
  kind: QuickContactKind;
  name: string;
  trusted: boolean;
  source: { savedId: string } | { transactionId: string };
};

export type PastPayment = {
  id: string;
  transaction_type: string;
  counterparty_reference: string | null;
  counterparty_name: string | null;
};

export type SavedPayee = {
  id: string;
  display_name: string;
  normalized_msisdn: string | null;
  merchant_code: string | null;
  trust_status: string;
};

export type PayAgainTarget =
  | { type: "pay_person"; msisdn: string; name: string | null }
  | { type: "pay_merchant"; merchantCode: string; name: string | null };

const MERCHANT_CODE = /^\d{3,12}$/;

export function payAgainTarget(txn: Omit<PastPayment, "id">): PayAgainTarget | null {
  const ref = txn.counterparty_reference?.trim();
  if (!ref) return null;
  const name = txn.counterparty_name?.trim() || null;
  if (txn.transaction_type === "send_money") {
    const msisdn = normalizeRwandaMsisdn(ref).normalized;
    return msisdn ? { type: "pay_person", msisdn, name } : null;
  }
  if (txn.transaction_type === "merchant_payment") {
    return MERCHANT_CODE.test(ref) ? { type: "pay_merchant", merchantCode: ref, name } : null;
  }
  return null;
}

/** Most recently paid first, then saved recipients never paid; one tile per number. */
export function mergeQuickContacts(
  past: readonly PastPayment[],
  saved: readonly SavedPayee[],
  limit = 12,
): QuickContact[] {
  const fromSaved = new Map<string, QuickContact>();
  for (const r of saved) {
    const kind: QuickContactKind | null = r.normalized_msisdn
      ? "pay_person"
      : r.merchant_code
      ? "pay_merchant"
      : null;
    if (!kind) continue;
    const key = `${kind}:${r.normalized_msisdn ?? r.merchant_code}`;
    fromSaved.set(key, {
      key,
      kind,
      name: r.display_name,
      trusted: r.trust_status === "trusted_by_user",
      source: { savedId: r.id },
    });
  }
  const out = new Map<string, QuickContact>();
  for (const t of past) {
    const target = payAgainTarget(t);
    if (!target) continue;
    const key = `${target.type}:${target.type === "pay_person" ? target.msisdn : target.merchantCode}`;
    if (out.has(key)) continue;
    const number = target.type === "pay_person"
      ? formatLocalMsisdn(target.msisdn)
      : target.merchantCode;
    out.set(key, fromSaved.get(key) ?? {
      key,
      kind: target.type,
      name: target.name ?? number,
      trusted: false,
      source: { transactionId: t.id },
    });
  }
  for (const [key, contact] of fromSaved) if (!out.has(key)) out.set(key, contact);
  return [...out.values()].slice(0, limit);
}

export function quickContactHref(contact: QuickContact): string {
  const query = "savedId" in contact.source
    ? `recipient=${encodeURIComponent(contact.source.savedId)}`
    : `from=${encodeURIComponent(contact.source.transactionId)}`;
  return `/pay/new/${contact.kind}?${query}`;
}

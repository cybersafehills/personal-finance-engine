// The people and businesses the Pay form can fill in with one tap: saved payees,
// and those paid before. PURE.

import { payAgainTarget, type PastPayment } from "../home/quick-contacts.ts";
import { normalizeAccountReference } from "./ekash.ts";
import { formatLocalMsisdn, normalizeRwandaMsisdn } from "./phone.ts";
import type { Receiver, ReceiverChoice } from "./receiver.ts";

export type Payee = {
  key: string;
  name: string;
  /** What goes in the receiver box. */
  text: string;
  /** Settles what the text is, as already known. */
  choice: ReceiverChoice;
  /** Set for a saved payee, so a draft can point at it. */
  savedId?: string;
};

export type SavedRow = {
  id: string;
  display_name: string;
  kind: string;
  normalized_msisdn: string | null;
  merchant_code: string | null;
  account_reference: string | null;
};

export function savedPayee(r: SavedRow): Payee | null {
  const base = { key: `s:${r.id}`, name: r.display_name, savedId: r.id };
  // By kind, as the phone app does: a biller or meter reference is not a bank account.
  if (r.kind === "phone" && r.normalized_msisdn) {
    return { ...base, text: formatLocalMsisdn(r.normalized_msisdn), choice: "phone" };
  }
  if (r.kind === "merchant" && r.merchant_code) {
    return { ...base, text: r.merchant_code, choice: "merchant" };
  }
  if (r.kind === "other" && r.account_reference) {
    return { ...base, text: r.account_reference, choice: "account" };
  }
  return null;
}

export function pastPayee(t: PastPayment): Payee | null {
  const target = payAgainTarget(t);
  if (!target) return null;
  const text = target.type === "pay_person"
    ? formatLocalMsisdn(target.msisdn)
    : target.merchantCode;
  return {
    key: `t:${t.id}`,
    name: target.name ?? text,
    text,
    choice: target.type === "pay_person" ? "phone" : "merchant",
  };
}

const identity = (p: Payee) => `${p.choice}:${p.text.replace(/\s/g, "")}`;

/** Newest payments first, one entry per receiver; a saved payee's own name wins. */
export function recentPayees(
  past: readonly PastPayment[],
  saved: readonly Payee[],
  limit = 8,
): Payee[] {
  const byIdentity = new Map(saved.map((p) => [identity(p), p]));
  const seen = new Set<string>();
  const out: Payee[] = [];
  for (const t of past) {
    const payee = pastPayee(t);
    if (!payee || seen.has(identity(payee))) continue;
    seen.add(identity(payee));
    out.push(byIdentity.get(identity(payee)) ?? payee);
    if (out.length >= limit) break;
  }
  return out;
}

/**
 * The saved payee the receiver names, if any. The kind must match as well as the
 * digits: a saved account number is not a merchant code that looks the same, and
 * a draft must never wear another payee's "trusted" mark.
 */
export function matchingSaved(
  saved: readonly Payee[],
  receiver: Receiver,
): Payee | undefined {
  return saved.find((p) => {
    switch (receiver.kind) {
      case "momo":
      case "ekash_wallet":
        return p.choice === "phone" &&
          normalizeRwandaMsisdn(p.text).normalized === receiver.msisdn;
      case "merchant":
        return p.choice === "merchant" && p.text.replace(/\s/g, "") === receiver.code;
      case "ekash_account":
        return p.choice === "account" &&
          normalizeAccountReference(p.text) === receiver.account;
      default:
        return false;
    }
  });
}

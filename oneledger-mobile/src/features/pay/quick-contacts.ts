import { getTransactions, type TransactionRow } from "@/features/transactions/queries";
import { NO_FILTERS } from "@/features/transactions/filters";
import { rowName } from "@/features/transactions/display";

import { loadOwnBanks } from "@/features/wallets/bank-numbers";
import { activeWorkspace } from "./payment-accounts";
import type { PayKind } from "./new-form";
import { getTrustedRecipients, type TrustedRecipient } from "./recipients";
import { formatLocalMsisdn, payAgainTarget } from "./target";

// People and merchants that can be paid again in one tap. Each one carries a
// payable number taken from the user's OWN data: a saved contact, or a past
// payment rebuilt with the same rules as "Pay again". A screen is only ever
// given a contact's key and looks it up here, so a link can't invent a payee.

export type QuickContact = {
  key: string;
  kind: PayKind;
  name: string;
  /** What goes in the number box: `078 123 4567`, or a merchant code. */
  number: string;
  trusted: boolean;
  /** A saved dial code: tapping it fills the code to dial, not a payee. */
  isCode?: boolean;
  /** One of the person's own bank accounts: its number is an account number, never a phone or a code. */
  ownBank?: boolean;
};

type Past = Pick<TransactionRow, "transaction_type" | "counterparty_reference" | "counterparty_name">;

/** Most recently paid first, then saved contacts never paid; one tile per number. */
export function mergeQuickContacts(past: readonly Past[], saved: readonly TrustedRecipient[], limit = 12): QuickContact[] {
  const fromSaved = new Map<string, QuickContact>();
  for (const r of saved) {
    if (r.kind === "phone" && r.msisdn) fromSaved.set(`pay_person:${r.msisdn}`, { key: `pay_person:${r.msisdn}`, kind: "pay_person", name: r.name, number: formatLocalMsisdn(r.msisdn), trusted: r.trusted });
    else if (r.kind === "merchant" && r.merchantCode) fromSaved.set(`pay_merchant:${r.merchantCode}`, { key: `pay_merchant:${r.merchantCode}`, kind: "pay_merchant", name: r.name, number: r.merchantCode, trusted: r.trusted });
  }
  const out = new Map<string, QuickContact>();
  for (const t of past) {
    const target = payAgainTarget(t);
    if (!target) continue;
    const id = target.type === "pay_person" ? target.msisdn : target.merchantCode;
    const key = `${target.type}:${id}`;
    if (out.has(key)) continue;
    const number = target.type === "pay_person" ? formatLocalMsisdn(target.msisdn) : target.merchantCode;
    out.set(key, fromSaved.get(key) ?? { key, kind: target.type, name: target.name ? rowName(target.name) : number, number, trusted: false });
  }
  for (const [key, contact] of fromSaved) if (!out.has(key)) out.set(key, contact);
  return [...out.values()].slice(0, limit);
}

/** Either source may fail (offline, a role that can't read one): the other still shows. */
export async function loadQuickContacts(): Promise<QuickContact[]> {
  const { workspaceId } = await activeWorkspace();
  const [past, saved] = await Promise.all([
    getTransactions({ limit: 60, filters: { ...NO_FILTERS, direction: "out" }, workspaceId }).catch(() => []),
    getTrustedRecipients().catch(() => []),
  ]);
  return mergeQuickContacts(past, saved);
}

/** The person's own bank accounts, first in the list of who to send to. Unreadable means none are offered. */
export async function loadOwnBankContacts(): Promise<QuickContact[]> {
  const { workspaceId } = await activeWorkspace();
  return (await loadOwnBanks(workspaceId)).map((b) => ({ key: `bank:${b.accountId}`, kind: "pay_person", name: b.name, number: b.number, trusted: false, ownBank: true }));
}

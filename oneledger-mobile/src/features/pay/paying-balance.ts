import { formatDateTime } from "@/lib/kigali-time";
import { formatAmount } from "../../../../web/shared/financial";

import type { Wallet } from "@/features/wallets/types";
import { getMessages } from "@/i18n/messages";
import { localizeAmount } from "@/lib/money";

/**
 * The one small line Express people see above the receiver box: the balance
 * OneLedger has recorded for the account they are paying from. It is the
 * figure from the wallet list, with the same honesty: never a number without
 * the status that supports it, and never presented as a live bank balance.
 */
export type PayingBalance = { text: string; accessibilityLabel: string };

export function payingBalance(wallet: Wallet | null | undefined, hidden = false): PayingBalance | null {
  if (!wallet) return null;
  const words = getMessages().pay.balance;
  if (hidden) return { text: words.hidden, accessibilityLabel: words.hidden };
  const { status, amountMinor, asOf } = wallet.balance;
  if (status === "unavailable" || amountMinor === null) {
    return { text: words.unknown, accessibilityLabel: words.unknownOf(wallet.name) };
  }
  const amount = localizeAmount(formatAmount(amountMinor, wallet.currency, false));
  const when = asOf ? formatDateTime(asOf) : null;
  if (status === "confirmed") {
    return {
      text: words.confirmed(amount, when),
      accessibilityLabel: words.confirmedLabel(wallet.name, amount, when),
    };
  }
  if (status === "estimated") {
    return {
      text: words.estimated(amount),
      accessibilityLabel: words.estimatedLabel(wallet.name, amount),
    };
  }
  return {
    text: words.lastKnown(amount, when),
    accessibilityLabel: words.lastKnownLabel(wallet.name, amount, when),
  };
}

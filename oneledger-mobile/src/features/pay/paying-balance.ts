import { getMessages } from "@/i18n";
import { formatDateTime } from "@/lib/kigali-time";
import { formatAmount } from "../../../../web/shared/financial";

import type { Wallet } from "@/features/wallets/types";

/**
 * The one small line Express people see above the receiver box: the balance
 * OneLedger has recorded for the account they are paying from. It is the
 * figure from the wallet list, with the same honesty: never a number without
 * the status that supports it, and never presented as a live bank balance.
 */
export type PayingBalance = { text: string; accessibilityLabel: string };

export function payingBalance(wallet: Wallet | null | undefined, hidden = false): PayingBalance | null {
  if (!wallet) return null;
  const m = getMessages().paySend;
  if (hidden) return { text: m.balanceHidden, accessibilityLabel: m.balanceHidden };
  const { status, amountMinor, asOf } = wallet.balance;
  if (status === "unavailable" || amountMinor === null) {
    return { text: m.balanceUnknown, accessibilityLabel: m.balanceUnknownLabel(wallet.name) };
  }
  const amount = formatAmount(amountMinor, wallet.currency, false);
  const when = asOf ? formatDateTime(asOf) : null;
  if (status === "confirmed") {
    return {
      text: m.balance(amount, when),
      accessibilityLabel: m.balanceLabel(wallet.name, amount, when),
    };
  }
  if (status === "estimated") {
    return {
      text: m.balanceEstimated(amount),
      accessibilityLabel: m.balanceEstimatedLabel(wallet.name, amount),
    };
  }
  return {
    text: m.balanceLast(amount, when),
    accessibilityLabel: m.balanceLastLabel(wallet.name, amount, when),
  };
}

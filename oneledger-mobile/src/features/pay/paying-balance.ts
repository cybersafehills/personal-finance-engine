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
  if (hidden) return { text: "Balance hidden", accessibilityLabel: "Balance hidden" };
  const { status, amountMinor, asOf } = wallet.balance;
  if (status === "unavailable" || amountMinor === null) {
    return { text: "Balance: not known yet", accessibilityLabel: `Balance of ${wallet.name}: not known yet` };
  }
  const amount = formatAmount(amountMinor, wallet.currency, false);
  const when = asOf ? formatDateTime(asOf) : null;
  if (status === "confirmed") {
    return {
      text: when ? `Balance ${amount} · ${when}` : `Balance ${amount}`,
      accessibilityLabel: `Balance of ${wallet.name}: ${amount}${when ? `, as of ${when}` : ""}`,
    };
  }
  if (status === "estimated") {
    return {
      text: `Balance about ${amount} · estimated`,
      accessibilityLabel: `Estimated balance of ${wallet.name}: about ${amount}`,
    };
  }
  return {
    text: when ? `Last known balance ${amount} · ${when}` : `Last known balance ${amount}`,
    accessibilityLabel: `Last known balance of ${wallet.name}: ${amount}${when ? `, as of ${when}` : ""}. It may no longer be right.`,
  };
}

/**
 * What is left on the paying account once this amount is sent, worked out as the person
 * types. Never shown when the balance is hidden or unknown. Fees are not included (the
 * provider sets them), and an estimated or old balance gives an "about" figure. A result
 * below zero says by how much the amount is over the balance.
 */
export type BalanceAfter = { text: string; accessibilityLabel: string; short: boolean };

export function balanceAfter(wallet: Wallet | null | undefined, amount: number | null, hidden = false): BalanceAfter | null {
  if (!wallet || hidden || amount === null || amount <= 0) return null;
  const { status, amountMinor } = wallet.balance;
  if (status === "unavailable" || amountMinor === null) return null;
  const left = amountMinor - BigInt(amount);
  const about = status === "confirmed" ? "" : "about ";
  if (left < 0n) {
    const over = formatAmount(-left, wallet.currency, false);
    return { text: `${about}${over} more than your balance`, accessibilityLabel: `The amount is ${about}${over} more than your balance.`, short: true };
  }
  const rest = formatAmount(left, wallet.currency, false);
  return {
    text: `Left after sending: ${about}${rest} · before fees`,
    accessibilityLabel: `Left after sending: ${about}${rest}, before fees.`,
    short: false,
  };
}

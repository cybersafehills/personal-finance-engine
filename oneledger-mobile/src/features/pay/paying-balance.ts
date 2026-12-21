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

/**
 * What is left on the paying account once this amount and its fee are sent, worked out as
 * the person types. The fee is the one they will actually pay: Save On's total for its
 * transfers when it is on and they haven't chosen one transfer, else the single-transfer
 * fee. A fee we don't know is never taken as zero: the figure then says "before fees".
 * Never shown when the balance is hidden or unknown; an estimated or old balance gives
 * an "about" figure. Below zero, it says by how much the payment is over the balance.
 */
export type AfterFee = { minor: bigint; saveOn: boolean; transfers?: number };
export type AfterSending = { main: string; sub: string; short: boolean; accessibilityLabel: string };

/** Plain grouped figures: "250". Grouped by hand: Hermes ignores locale grouping for bigint. */
const num = (v: bigint) => localizeAmount(v.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ","));

export function afterSending(wallet: Wallet | null | undefined, amount: number | null, hidden: boolean, fee: AfterFee | null): AfterSending | null {
  if (!wallet || hidden || amount === null || amount <= 0) return null;
  const { status, amountMinor } = wallet.balance;
  if (status === "unavailable" || amountMinor === null) return null;
  const words = getMessages().pay.after;
  const left = amountMinor - BigInt(amount) - (fee?.minor ?? 0n);
  const about = status !== "confirmed";
  // One quiet note on what was counted; the working itself stays out of the way.
  const sub = !fee ? words.feeNotListed : fee.minor === 0n ? words.noFee : fee.saveOn ? words.inclSaveOn(num(fee.minor)) : words.inclFee(num(fee.minor));
  if (left < 0n) {
    const over = localizeAmount(formatAmount(-left, wallet.currency, false));
    return { main: words.short(about, over), sub, short: true, accessibilityLabel: words.shortLabel(about, over, sub) };
  }
  const rest = localizeAmount(formatAmount(left, wallet.currency, false));
  return { main: words.left(about, rest), sub, short: false, accessibilityLabel: words.leftLabel(about, rest, sub) };
}

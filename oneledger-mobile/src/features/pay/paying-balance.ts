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
const num = (v: bigint) => v.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");

export function afterSending(wallet: Wallet | null | undefined, amount: number | null, hidden: boolean, fee: AfterFee | null): AfterSending | null {
  if (!wallet || hidden || amount === null || amount <= 0) return null;
  const { status, amountMinor } = wallet.balance;
  if (status === "unavailable" || amountMinor === null) return null;
  const left = amountMinor - BigInt(amount) - (fee?.minor ?? 0n);
  const about = status === "confirmed" ? "" : "≈ ";
  const spokenAbout = status === "confirmed" ? "" : "about ";
  // One quiet note on what was counted; the working itself stays out of the way.
  const sub = !fee ? "fee not listed" : fee.minor === 0n ? "no fee" : fee.saveOn ? `incl. ${num(fee.minor)} Save On fees` : `incl. ${num(fee.minor)} fee`;
  if (left < 0n) {
    const over = formatAmount(-left, wallet.currency, false);
    return { main: `${about}${over} short`, sub, short: true, accessibilityLabel: `Not enough balance: ${spokenAbout}${over} short, ${sub}.` };
  }
  const rest = formatAmount(left, wallet.currency, false);
  return { main: `${about}${rest} left`, sub, short: false, accessibilityLabel: `Left after sending: ${spokenAbout}${rest}, ${sub}.` };
}

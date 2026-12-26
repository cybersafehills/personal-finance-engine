import { getAppContent } from "@/features/app-content/content";
import { getMessages } from "@/i18n/messages";

import type { Wallet } from "./types";

// When Home should ask for a balance, and which wallet the "Add your balance"
// sheet should fill in. A new person sees "—" until a MoMo message with a
// balance arrives, which can be days; asking once turns that into a number now.
// Pure, so it is tested without a screen.

export type BalancePrompt =
  | { kind: "add"; label: string }
  | { kind: "update"; label: string }
  | null;

/**
 * "add" when there is no wallet or no balance yet; "update" when the balance is
 * out of date (a typed balance older than a week, or messages that don't add
 * up - a newer balance from the person resets both). Nothing for a current one.
 */
export function balancePrompt(wallet: Wallet | null | undefined): BalancePrompt {
  if (!wallet || wallet.balance.status === "unavailable") return { kind: "add", label: getMessages().balance.add };
  if (wallet.balance.status === "stale") return { kind: "update", label: getMessages().balance.update };
  return null;
}

/**
 * The wallet the sheet fills in when none was named: the main wallet if it has
 * no balance, then any wallet without one, then the main wallet, then the first.
 * null means there is no wallet yet, so the sheet creates one.
 */
export function pickBalanceTarget(wallets: Wallet[], accountId?: string | null): Wallet | null {
  if (accountId) return wallets.find((w) => w.id === accountId) ?? null;
  const missing = (w: Wallet) => w.balance.status === "unavailable" || w.balance.status === "stale";
  return wallets.find((w) => w.isPrimary && missing(w))
    ?? wallets.find(missing)
    ?? wallets.find((w) => w.isPrimary)
    ?? wallets[0]
    ?? null;
}

/**
 * The code that shows the balance on the phone, where we know it. The codes are set
 * in the platform console; a network without one gets no button.
 */
export function balanceCheckCode(provider: string | null | undefined): string | null {
  const { balance_mtn, balance_airtel } = getAppContent().settings;
  return (provider === "mtn_momo" ? balance_mtn : provider === "airtel_money" ? balance_airtel : "") || null;
}

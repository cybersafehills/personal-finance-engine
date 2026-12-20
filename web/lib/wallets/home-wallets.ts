// The per-wallet cards Home swipes through. PURE (no imports) so it is
// unit-tested with `deno test`.
//
// Each wallet has its own accounting, so Home shows one card per wallet rather
// than adding them together. The default wallet (the workspace's primary
// account) comes first, so it is what you see before you swipe.

export type HomeWalletCard = {
  id: string;
  name: string;
  /** `accounts.provider`; with the name, decides the logo. */
  provider: string;
  currency: string;
  /** e.g. "MTN Mobile Money · RWF". */
  subtitle: string;
  /** Already formatted for the wallet's own currency; null = no balance yet. */
  amountText: string | null;
  asOfIso: string | null;
  /** How far to trust the figure, in words ("Confirmed", "Estimated", ...). */
  statusLabel: string;
  /** True only for a confirmed figure; pending/estimated/stale never animate. */
  confirmed?: boolean;
  isDefault: boolean;
  /** Ask for a balance on the card: "add" when there is none, "update" when it is out of date. */
  balancePrompt?: BalancePromptKind | null;
};

export type BalancePromptKind = "add" | "update";

/**
 * A new person sees "—" until a provider message with a balance arrives, which
 * can take days; Home asks them for it instead. Current figures ask nothing.
 */
export function balancePromptFor(status: string): BalancePromptKind | null {
  if (status === "unavailable") return "add";
  if (status === "stale") return "update";
  return null;
}

/** Where the card's button goes: that wallet's own "I checked my balance", already open. */
export function recordBalanceHref(walletId: string): string {
  return `/wallets?record=${encodeURIComponent(walletId)}#wallet-${encodeURIComponent(walletId)}`;
}

/** Default first; everyone else keeps their given (already name-sorted) order. */
export function orderForHome<T extends { isDefault: boolean }>(
  cards: readonly T[],
): T[] {
  return [
    ...cards.filter((c) => c.isDefault),
    ...cards.filter((c) => !c.isDefault),
  ];
}

// Which wallet does a message belong to? The last boundary of the reader.
//
// A phone is connected to ONE wallet, but it receives messages from every
// provider its owner uses. A message may only be recorded in a wallet of its
// own provider: the connected one if it fits, else the only one that fits
// among the same person's wallets in the same Space. None, or more than one:
// it is not recorded. We never pick.

import { BANKS, type MessageOwner } from "./identity.ts";

export type WalletCandidate = {
  id: string;
  workspaceId: string;
  provider: string | null;
  isActive: boolean;
  archivedAt: string | null;
  ownerUserId: string | null;
  /** Names the owner gave it, used to tell banks apart. */
  names: string[];
  maskedIdentifier: string | null;
};

export type WalletChoice =
  | { ok: true; walletId: string; rerouted: boolean }
  | { ok: false; reason: "NO_MATCHING_WALLET" | "SEVERAL_MATCHING_WALLETS" };

const WALLET_PROVIDER = {
  mtn_momo: "mtn_momo",
  airtel_money: "airtel_money",
  bank_sms: "bank",
} as const;

/** Banks a wallet is named after. */
function banksNamed(names: string[]): string[] {
  const text = names.join(" | ");
  return BANKS.filter(([, brand]) =>
    new RegExp(`(?<![a-z])(?:${brand})(?![a-z])`, "i").test(text)
  ).map(([key]) => key);
}

function lastDigits(value: string | null): string | null {
  const digits = value?.match(/(\d{3,})\D*$/)?.[1];
  return digits ? digits.slice(-4) : null;
}

function fits(
  wallet: WalletCandidate,
  owner: MessageOwner,
  accountDigits: string | null,
): boolean {
  if (!wallet.isActive || wallet.archivedAt) return false;
  if (wallet.provider !== WALLET_PROVIDER[owner.provider]) return false;
  if (owner.provider !== "bank_sms") return true;
  const named = banksNamed(wallet.names);
  if (named.length > 0 && !named.includes(owner.institution ?? "")) {
    return false;
  }
  const mine = lastDigits(wallet.maskedIdentifier);
  const theirs = lastDigits(accountDigits);
  if (mine && theirs) {
    const n = Math.min(mine.length, theirs.length);
    if (mine.slice(-n) !== theirs.slice(-n)) return false;
  }
  return true;
}

export function chooseWallet(
  bound: WalletCandidate,
  others: WalletCandidate[],
  owner: MessageOwner,
  accountDigits: string | null = null,
): WalletChoice {
  // A phone connected to a wallet its owner retired records nothing anywhere:
  // the caller re-checks the wallet and refuses.
  if (!bound.isActive || bound.archivedAt) {
    return { ok: true, walletId: bound.id, rerouted: false };
  }
  // A wallet whose provider was never said ("other", or none) keeps taking the
  // MTN messages it always took.
  const unsaid = bound.provider === null || bound.provider === "other";
  if (
    fits(bound, owner, accountDigits) ||
    (owner.provider === "mtn_momo" && unsaid)
  ) {
    return { ok: true, walletId: bound.id, rerouted: false };
  }
  const matching = others.filter((w) =>
    w.id !== bound.id && w.workspaceId === bound.workspaceId &&
    bound.ownerUserId !== null && w.ownerUserId === bound.ownerUserId &&
    fits(w, owner, accountDigits)
  );
  if (matching.length === 1) {
    return { ok: true, walletId: matching[0].id, rerouted: true };
  }
  return {
    ok: false,
    reason: matching.length === 0
      ? "NO_MATCHING_WALLET"
      : "SEVERAL_MATCHING_WALLETS",
  };
}

// Which wallet does a message belong to? The last boundary of the reader.
//
// A phone is connected to ONE wallet, but it receives messages from every
// provider its owner uses. A message may only be recorded in a wallet of its
// own provider: the connected one if it fits, else the only one that fits
// among the same person's wallets in the same Space. None, or more than one:
// it is not recorded. We never pick.

import { NO_CLUES, type WalletClues } from "./fields.ts";
import { BANKS, type MessageOwner } from "./identity.ts";

export type WalletCandidate = {
  id: string;
  workspaceId: string;
  provider: string | null;
  currency: string;
  isActive: boolean;
  archivedAt: string | null;
  ownerUserId: string | null;
  /** Names the owner gave it, used to tell banks apart. */
  names: string[];
  maskedIdentifier: string | null;
  /** Account endings its earlier messages showed. */
  knownEndings?: string[];
  /** What it held just before the message, from its last known balance. */
  heldBefore?: number | null;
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

/** Another wallet of the same person, in the same Space. */
function sharesOwner(bound: WalletCandidate, other: WalletCandidate): boolean {
  return other.id !== bound.id && other.workspaceId === bound.workspaceId &&
    bound.ownerUserId !== null && other.ownerUserId === bound.ownerUserId;
}

function lastDigits(value: string | null): string | null {
  const digits = value?.match(/(\d{3,})\D*$/)?.[1];
  return digits ? digits.slice(-4) : null;
}

const sameEnding = (a: string, b: string): boolean => {
  const n = Math.min(a.length, b.length);
  return a.slice(-n) === b.slice(-n);
};

/** Is this account number the wallet's? Null when either is not known. */
function isAccountOf(
  wallet: WalletCandidate,
  shown: string | null,
): boolean | null {
  const theirs = lastDigits(shown);
  const mine = lastDigits(wallet.maskedIdentifier);
  if (!theirs) return null;
  if (mine) return sameEnding(mine, theirs);
  const learned = (wallet.knownEndings ?? []).map(lastDigits)
    .filter((d): d is string => d !== null);
  return learned.length > 0 ? learned.some((d) => sameEnding(d, theirs)) : null;
}

/**
 * The balance the message gives, minus the payment, is what the wallet already
 * held. Two accounts do not agree to the franc by chance, and a stranger does
 * not know the figure. Balances are kept in whole francs, hence the 1.
 */
function balanceFollows(wallet: WalletCandidate, clues: WalletClues): boolean {
  const held = wallet.heldBefore ?? null;
  if (held === null || clues.before === null) return false;
  // "Received 5,000, balance 5,000" proves nothing on an empty wallet.
  if (clues.direction === "in" && held < 100) return false;
  return Math.abs(held - clues.before) <= 1;
}

function fits(
  wallet: WalletCandidate,
  owner: MessageOwner,
  clues: WalletClues,
): boolean {
  if (!wallet.isActive || wallet.archivedAt) return false;
  if (wallet.provider !== WALLET_PROVIDER[owner.provider]) return false;
  if (owner.provider !== "bank_sms") return true;
  // The reader only reads francs: they never belong in a dollar account.
  if (wallet.currency !== "RWF") return false;
  const named = banksNamed(wallet.names);
  if (
    owner.institution && named.length > 0 && !named.includes(owner.institution)
  ) return false;
  // Money moved to your other account did not leave that one.
  if (isAccountOf(wallet, clues.otherAccount) === true) return false;
  // The number its owner gave it is a fact. One learned from messages is not:
  // a difference there is a question for the person, not a refusal.
  return wallet.maskedIdentifier === null ||
    isAccountOf(wallet, clues.account) !== false;
}

export function chooseWallet(
  bound: WalletCandidate,
  others: WalletCandidate[],
  owner: MessageOwner,
  clues: WalletClues = NO_CLUES,
): WalletChoice {
  // A phone connected to a wallet its owner retired records nothing anywhere:
  // the caller re-checks the wallet and refuses.
  if (!bound.isActive || bound.archivedAt) {
    return { ok: true, walletId: bound.id, rerouted: false };
  }
  const chosen = (w: WalletCandidate): WalletChoice => ({
    ok: true,
    walletId: w.id,
    rerouted: w.id !== bound.id,
  });
  const mine = [bound, ...others.filter((w) => sharesOwner(bound, w))];

  if (owner.provider === "bank_sms") {
    const banks = mine.filter((w) => fits(w, owner, clues));
    if (banks.length === 0) return { ok: false, reason: "NO_MATCHING_WALLET" };
    // The account number settles it; then the running balance. If they point to
    // different wallets, or to several, nothing is settled.
    const numbered = banks.filter((w) => isAccountOf(w, clues.account));
    if (numbered.length === 1) return chosen(numbered[0]);
    if (numbered.length === 0) {
      const following = banks.filter((w) => balanceFollows(w, clues));
      if (following.length === 1) return chosen(following[0]);
      // A message that names its bank goes to that bank's only wallet. One that
      // does not may come from a bank the person has not added: they are asked,
      // even with a single bank wallet.
      if (
        owner.institution && banks.length === 1 &&
        isAccountOf(banks[0], clues.account) !== false
      ) return chosen(banks[0]);
    }
    return { ok: false, reason: "SEVERAL_MATCHING_WALLETS" };
  }

  // A wallet whose provider was never said ("other", or none) keeps taking the
  // MTN messages it always took.
  const unsaid = bound.provider === null || bound.provider === "other";
  if (
    fits(bound, owner, clues) || (owner.provider === "mtn_momo" && unsaid)
  ) return chosen(bound);
  const matching = mine.filter((w) =>
    w.id !== bound.id && fits(w, owner, clues)
  );
  if (matching.length === 1) return chosen(matching[0]);
  return {
    ok: false,
    reason: matching.length === 0
      ? "NO_MATCHING_WALLET"
      : "SEVERAL_MATCHING_WALLETS",
  };
}

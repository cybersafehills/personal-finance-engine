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
  currency: string;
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

/** Another wallet of the same person, in the same Space. */
function sharesOwner(bound: WalletCandidate, other: WalletCandidate): boolean {
  return other.id !== bound.id && other.workspaceId === bound.workspaceId &&
    bound.ownerUserId !== null && other.ownerUserId === bound.ownerUserId;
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
  // The reader only reads francs: they never belong in a dollar account.
  if (wallet.currency !== "RWF") return false;
  const named = banksNamed(wallet.names);
  if (
    owner.institution && named.length > 0 && !named.includes(owner.institution)
  ) return false;
  const mine = lastDigits(wallet.maskedIdentifier);
  const theirs = lastDigits(accountDigits);
  if (mine && theirs) {
    const n = Math.min(mine.length, theirs.length);
    if (mine.slice(-n) !== theirs.slice(-n)) return false;
  }
  return true;
}

/** The message shows an account number, and it is this wallet's. */
function sameAccount(
  wallet: WalletCandidate,
  accountDigits: string | null,
): boolean {
  return lastDigits(wallet.maskedIdentifier) !== null &&
    lastDigits(accountDigits) !== null;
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
  // A bank that does not say which one it is may be a bank the person has not
  // added. Only the account number settles it; otherwise they are asked, even
  // with a single bank wallet.
  if (owner.provider === "bank_sms" && !owner.institution) {
    const banks = [bound, ...others.filter((w) => sharesOwner(bound, w))]
      .filter((w) => fits(w, owner, accountDigits));
    const certain = banks.filter((w) => sameAccount(w, accountDigits));
    if (certain.length === 1) {
      return {
        ok: true,
        walletId: certain[0].id,
        rerouted: certain[0].id !== bound.id,
      };
    }
    return {
      ok: false,
      reason: banks.length === 0
        ? "NO_MATCHING_WALLET"
        : "SEVERAL_MATCHING_WALLETS",
    };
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
    sharesOwner(bound, w) && fits(w, owner, accountDigits)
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

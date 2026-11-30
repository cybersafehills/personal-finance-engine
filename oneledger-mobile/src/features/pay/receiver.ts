import { normalizeAccountReference } from "@/features/ussd/ekash";

import { normalizeRwandaMsisdn } from "./target";

// Which way a "send money" goes, decided from who pays and what was typed. From an MTN
// account: another MTN number is an ordinary MoMo send; an Airtel number or a bank
// account goes over eKash. Pure, and it never guesses where a wrong guess would send
// money somewhere else: unclear input is asked about, unfinished input waits.

export type PayerNetwork = "mtn" | "airtel" | null;
export type ReceiverChoice = "phone" | "account" | null;

export type Receiver =
  | { kind: "empty" }
  /** Looks like a phone number that isn't finished. */
  | { kind: "incomplete" }
  /** Could be a phone number or a bank account; the person says which. */
  | { kind: "ambiguous"; msisdn: string | null; account: string }
  | { kind: "invalid" }
  /** MTN to MTN (or Airtel to Airtel): the ordinary send. */
  | { kind: "momo"; msisdn: string }
  | { kind: "ekash_wallet"; msisdn: string; local: string }
  | { kind: "ekash_account"; account: string }
  /** eKash from this app is MTN's code, so an MTN account has to pay. */
  | { kind: "needs_mtn" };

const networkOf = (msisdn: string): "mtn" | "airtel" => (/^2507[89]/.test(msisdn) ? "mtn" : "airtel");

function phone(msisdn: string, payer: PayerNetwork): Receiver {
  const receiver = networkOf(msisdn);
  // An unknown payer (no accounts loaded) is treated as MTN, whose menu both routes use.
  if ((payer ?? "mtn") === receiver) return { kind: "momo", msisdn };
  if (payer === "airtel") return { kind: "needs_mtn" };
  return { kind: "ekash_wallet", msisdn, local: `0${msisdn.slice(3)}` };
}

function account(reference: string, payer: PayerNetwork): Receiver {
  return payer === "airtel" ? { kind: "needs_mtn" } : { kind: "ekash_account", account: reference };
}

export function readReceiver(text: string, payer: PayerNetwork, choice: ReceiverChoice = null): Receiver {
  const raw = text.trim();
  if (!raw) return { kind: "empty" };
  const phoneShaped = /^[+\d\s()-]+$/.test(raw);
  const compact = raw.replace(/[\s()-]/g, "");
  // An account is kept exactly as typed (only spaces go, as the eKash code requires).
  const reference = normalizeAccountReference(raw);

  if (phoneShaped) {
    // Written as a phone number: 07… or +250….
    if (/^(07|\+)/.test(compact) || compact === "0") {
      const msisdn = normalizeRwandaMsisdn(compact);
      if (msisdn) return phone(msisdn, payer);
      const full = compact.startsWith("+") ? 13 : 10;
      if (compact.length < full) return { kind: "incomplete" };
      if (compact.startsWith("+")) return { kind: "invalid" };
    }
    // 7XXXXXXXX, 2507… and 002507… are written like phones and like account numbers.
    // Ten digits starting 07 that aren't a mobile number are unclear too.
    const unclear = /^7[2389]\d{7}$|^2507\d{8}$|^002507\d{8}$|^07\d{8}$/.test(compact);
    if (unclear) {
      if (!reference) return { kind: "invalid" };
      const msisdn = normalizeRwandaMsisdn(compact.replace(/^00/, ""));
      if (choice === "account") return account(reference, payer);
      if (choice === "phone" && msisdn) return phone(msisdn, payer);
      return { kind: "ambiguous", msisdn, account: reference };
    }
  }
  // Short input is more likely a typo or a merchant code than an account.
  return reference && /\d/.test(reference) && reference.length >= MIN_ACCOUNT_LENGTH ? account(reference, payer) : { kind: "invalid" };
}

/** Why nothing can be sent yet, in the person's words; null when the receiver is usable. */
export function receiverProblem(r: Receiver): string | null {
  switch (r.kind) {
    case "empty": return "Enter a phone number or bank account number.";
    case "incomplete": return "Enter the full phone number, like 078 123 4567.";
    case "ambiguous": return "Say whether this is a phone number or a bank account.";
    case "invalid": return "Enter a phone number or a full bank account number. It can't contain * or #.";
    case "needs_mtn": return "Choose an MTN MoMo account to send to another network or a bank.";
    default: return null;
  }
}

/** The shortest text taken to be a bank account. The Use eKash screen has no such floor. */
const MIN_ACCOUNT_LENGTH = 8;

/** The most eKash sends in one transfer. */
export const EKASH_LIMIT_RWF = 10_000_000;

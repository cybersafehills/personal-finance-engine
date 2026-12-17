import { normalizeAccountReference } from "@/features/ussd/ekash";

import { normalizeRwandaMsisdn } from "./target";

// The one place a receiver ID becomes a kind of payment, from who pays and what was
// typed: a merchant code, a mobile number on the payer's own network (ordinary send),
// or another network or a bank account (eKash). Pure, and it never guesses where a
// wrong guess would send money somewhere else: unclear input is asked about,
// unfinished input waits, and a likely-but-not-certain reading can be changed.

export type PayerNetwork = "mtn" | "airtel" | null;
export type ReceiverChoice = "phone" | "account" | "merchant" | null;
/** Whose eKash it is. Only MTN has a verified code carrying the receiver and amount. */
export type Via = "mtn" | "airtel";

export type Receiver =
  | { kind: "empty" }
  /** Looks like a number that isn't finished. */
  | { kind: "incomplete" }
  /** Written both like a phone number and like an account; the person says which. */
  | { kind: "ambiguous"; msisdn: string | null; account: string }
  | { kind: "invalid" }
  /**
   * MoMoPay. `canBe` lists other readings the same digits allow. `missing` is set when
   * the code starts like a mobile number: how many digits a phone number would still need.
   * Such a code can be paid, but is checked once first.
   */
  | { kind: "merchant"; code: string; canBe: "account"[]; missing?: number }
  /** MTN to MTN, or Airtel to Airtel: the ordinary send. */
  | { kind: "momo"; msisdn: string }
  | { kind: "ekash_wallet"; msisdn: string; local: string; via: Via }
  | { kind: "ekash_account"; account: string; via: Via; canBe: "merchant"[] }
  /** Merchant codes are paid with MTN MoMo only. */
  | { kind: "needs_mtn" }
  /** A dial code the person typed (*…#). It is dialled as written; nothing is built or recorded. */
  | { kind: "ussd"; code: string; complete: boolean };

/** The shortest digits taken to be a bank account without being told. */
const MIN_ACCOUNT_LENGTH = 8;
/** Digits this short are read as a merchant code; the server accepts codes up to 12. */
const MERCHANT_FROM = 3;
const MERCHANT_TO = 12;

/** The most eKash sends in one transfer. */
export const EKASH_LIMIT_RWF = 10_000_000;

export const networkOf = (msisdn: string): Via => (/^2507[89]/.test(msisdn) ? "mtn" : "airtel");
/** An unknown payer (no accounts loaded) is treated as MTN, whose menu both routes use. */
const viaOf = (payer: PayerNetwork): Via => payer ?? "mtn";

function phone(msisdn: string, payer: PayerNetwork): Receiver {
  const via = viaOf(payer);
  if (via === networkOf(msisdn)) return { kind: "momo", msisdn };
  return { kind: "ekash_wallet", msisdn, local: `0${msisdn.slice(3)}`, via };
}

function account(reference: string, payer: PayerNetwork): Receiver {
  const digitsOnly = /^\d+$/.test(reference);
  return { kind: "ekash_account", account: reference, via: viaOf(payer), canBe: digitsOnly && reference.length <= MERCHANT_TO ? ["merchant"] : [] };
}

function merchant(code: string, payer: PayerNetwork, missing = 0): Receiver {
  // From Airtel a merchant code can't be paid, so a phone-like one is just unfinished.
  if (payer === "airtel") return missing ? { kind: "incomplete" } : { kind: "needs_mtn" };
  return { kind: "merchant", code, canBe: ["account"], ...(missing ? { missing } : {}) };
}

/** The mobile prefixes: MTN 078 and 079, Airtel 072 and 073. A phone number has 10 digits. */
const MOBILE_START = /^07[2389]\d*$/;

export function readReceiver(text: string, payer: PayerNetwork, choice: ReceiverChoice = null): Receiver {
  const raw = text.trim();
  if (!raw) return { kind: "empty" };
  // Starts with * or #: a dial code, passed to the dialer exactly as typed.
  if (/^[*#][\d\s*#]*$/.test(raw) && /\d/.test(raw)) {
    const code = raw.replace(/\s/g, "");
    return { kind: "ussd", code, complete: code.endsWith("#") };
  }
  const phoneShaped = /^[+\d\s()-]+$/.test(raw);
  const compact = raw.replace(/[\s()-]/g, "");
  // Digits as they'd be dialled: spaces only. Dashes or brackets mean it isn't a merchant code.
  const plain = raw.replace(/\s/g, "");
  // An account is kept exactly as typed (only spaces go, as the eKash code requires).
  const reference = normalizeAccountReference(raw);
  const couldBeCode = /^\d+$/.test(plain) && plain.length >= MERCHANT_FROM && plain.length <= MERCHANT_TO;

  // Told what it is: a scan, a poster, a saved contact, or the person's own correction.
  if (choice === "merchant" && couldBeCode) return merchant(plain, payer);
  if (choice === "account" && reference && /\d/.test(reference)) return account(reference, payer);

  if (phoneShaped) {
    // Some merchant codes start like a mobile number. Short of 10 digits it can be paid
    // as one, with the missing digits pointed out in case a phone number was meant.
    if (MOBILE_START.test(plain) && plain.length < 10) return merchant(plain, payer, 10 - plain.length);
    // Written as a phone number: +250…, an unfinished 0 or 07, or ten digits from 07.
    if (compact === "0" || compact === "07" || compact.startsWith("+") || (compact.startsWith("07") && (compact.length === 10 || MOBILE_START.test(compact)))) {
      const msisdn = normalizeRwandaMsisdn(compact);
      if (msisdn) return phone(msisdn, payer);
      const full = compact.startsWith("+") ? 13 : 10;
      if (compact.length < full) return { kind: "incomplete" };
      if (compact.startsWith("+")) return { kind: "invalid" };
    }
    if (/^(00)?2507\d{0,7}$/.test(compact)) return { kind: "incomplete" };
    // 7XXXXXXXX, 2507… and 002507… are written like phones and like account numbers.
    // Ten digits starting 07 that aren't a mobile number are unclear too.
    if (/^7[2389]\d{7}$|^2507\d{8}$|^002507\d{8}$|^07\d{8}$/.test(compact)) {
      if (!reference) return { kind: "invalid" };
      const msisdn = normalizeRwandaMsisdn(compact.replace(/^00/, ""));
      if (choice === "phone" && msisdn) return phone(msisdn, payer);
      return { kind: "ambiguous", msisdn, account: reference };
    }
    if (/^\d{1,2}$/.test(plain)) return { kind: "incomplete" };
    if (couldBeCode && plain.length < MIN_ACCOUNT_LENGTH) return merchant(plain, payer);
  }
  return reference && /\d/.test(reference) && reference.length >= MIN_ACCOUNT_LENGTH ? account(reference, payer) : { kind: "invalid" };
}

/** The line that points out a possibly unfinished phone number, or null. */
export function missingDigitsNote(r: Receiver): string | null {
  if (r.kind !== "merchant" || !r.missing) return null;
  return `If this is a phone number, ${r.missing} digit${r.missing === 1 ? " is" : "s are"} missing.`;
}

/** What the app took the receiver to be, in a few words; null while there is nothing to name. */
export function receiverLabel(r: Receiver): string | null {
  switch (r.kind) {
    case "momo": return `${networkOf(r.msisdn) === "mtn" ? "MTN" : "Airtel"} number`;
    case "ekash_wallet": return `${networkOf(r.msisdn) === "mtn" ? "MTN" : "Airtel"} number · eKash`;
    case "ekash_account": return "Bank account · eKash";
    case "merchant": return "Merchant code";
    case "ussd": return "Dial code";
    case "incomplete": return "Keep typing";
    default: return null;
  }
}

/** Why nothing can be sent yet, in the person's words; null when the receiver is usable. */
export function receiverProblem(r: Receiver): string | null {
  switch (r.kind) {
    case "empty": return "Enter a phone number, bank account or merchant code.";
    case "incomplete": return "Enter the full number.";
    case "ambiguous": return "Say whether this is a phone number or a bank account.";
    case "invalid": return "Enter a phone number, bank account or merchant code. To dial a code, start it with *.";
    case "ussd": return r.complete ? null : "End the code with # to dial it.";
    case "needs_mtn": return "Merchant codes are paid with MTN MoMo. Choose an MTN account.";
    default: return null;
  }
}

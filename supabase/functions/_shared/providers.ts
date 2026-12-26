// Provider detection for the universal capture endpoint. Given the raw message
// text, and the sender's provider when the phone sends one we know, decide which
// provider adapter should own it. The Kotlin port has the text only. Pure, deterministic, no I/O - the full
// provider-specific parse happens later in the normalizing processor.
//
// Adding a provider = append one matcher. The matcher's `detect` should be
// permissive enough that a genuine-but-unparseable message from that provider
// still becomes preserved evidence (the processor's parser makes the final
// "parseable vs review" call), but tight enough that unrelated SMS
// (OTP codes, marketing, airtime top-up receipts) are turned away without
// writing evidence.
//
// This module is ported verbatim to Kotlin, which runs the same matchers
// on-device so a non-financial notification never leaves the phone:
//   - the mobile app's capture engine (ADR 0019 §3):
//     `oneledger-mobile/modules/oneledger-capture/android/src/main/java/me/oneledger/companion/detection/ProviderMatchers.kt`
//   - the standalone Android companion being retired (ADR 0010 §2):
//     `android/app/src/main/java/me/oneledger/companion/detection/ProviderMatchers.kt`
// When a matcher changes here, change the Kotlin ports in the same PR and add
// the new accept/reject cases to `tests/provider-cases.json`: that one file is
// run against this module (`tests/provider_cases_test.ts`) AND against the
// mobile app's Kotlin port (`ProviderCasesTest`), so the two cannot drift.

import {
  identifyOwner,
  type MessageOwner,
  reportsMoneyMoving,
} from "./message-reader/identity.ts";

export type DetectedProvider = {
  /** Canonical provider identifier, e.g. `mtn_momo`. */
  providerKey: string;
  /** The connector adapter contract key, e.g. `mtn_momo_sms_v1`. */
  connectorKey: string;
  channel: "sms";
};

export type ProviderMatcher = DetectedProvider & {
  /** `sender`: the provider the phone names as the sender (sender.ts), if known. */
  detect(message: string, sender: MessageOwner | null): boolean;
};

// MTN Rwanda Mobile Money SMS. Markers seen across every real fixture in
// ingest-momo/tests/fixtures.ts: an RWF amount plus at least one MTN-specific
// token or a Mobile Money transaction verb.
const MTN_MARKERS = [
  /y['’]ello/i,
  /mobile\s?money/i,
  /\bTxId:/i,
  /\bFT\s?Id:/i,
  /\bET\s?Id:/i,
  /\*(?:RW|EN)#\s*$/i,
  /\bDial\s+\*\d/i,
];
const MTN_VERBS = [
  /payment of\s+[\d,]+\s+RWF/i,
  /[\d,]+\s+RWF\s+transferred to\b/i,
  /you have received\s+[\d,]+\s+RWF/i,
  /a transaction of\s+[\d,]+\s+RWF/i,
  /transaction with amount\s+[\d,]+\s+RWF/i,
];

function looksLikeMtnMomo(
  message: string,
  sender: MessageOwner | null,
): boolean {
  if (!/\bRWF\b/i.test(message)) return false;
  const owner = identifyOwner(message, sender);
  if (owner && owner.provider !== "mtn_momo") return false;
  if (sender) {
    // Another provider sent it, or its text contradicts who sent it.
    if (sender.provider !== "mtn_momo") return false;
    if (owner && reportsMoneyMoving(message)) return true;
  }
  return MTN_MARKERS.some((r) => r.test(message)) ||
    MTN_VERBS.some((r) => r.test(message));
}

// Prepaid-electricity ("Cash Power") receipts. These come from the electricity
// VENDOR's own SMS sender - NOT from MTN MoMo - in two real wordings: English
// ("Cashpower Token: NNNN-NNNN-NNNN-NNNN-NNNN / Purchased 11.90 KWh for 5,000
// RWF ...") and Kinyarwanda ("Tokeni: NNNN-... / Konteri: ... / 1,000 RWF =
// 2.4 kWh ..."). Detection needs all three of: a labelled 20-digit token, the
// word kWh, and an RWF amount. An OTP or promo with digit groups has no kWh and
// is turned away. This matcher MUST come before MTN: the English receipt
// contains "TxID:", which MTN's marker list would otherwise claim.
const UTILITY_TOKEN_LINE =
  /\b(?:cash\s?power\s+token|tokeni)\s*:?\s*\d{4}(?:[-\s]\d{4}){4}(?!\d)/i;

function looksLikeUtilityReceipt(message: string): boolean {
  return UTILITY_TOKEN_LINE.test(message) && /\bkwh\b/i.test(message) &&
    /\bRWF\b/i.test(message);
}

// Airtel Money and banks: only when the message itself speaks as that provider
// (message-reader/identity.ts) and reports money moving. They come before MTN,
// whose verbs ("you have received 5,000 RWF") every provider uses.
const speaksFor = (provider: string) =>
(
  message: string,
  sender: MessageOwner | null,
): boolean =>
  identifyOwner(message, sender)?.provider === provider &&
  reportsMoneyMoving(message);

export const PROVIDER_MATCHERS: ProviderMatcher[] = [
  {
    providerKey: "utility_receipt",
    connectorKey: "utility_receipt_sms_v1",
    channel: "sms",
    detect: looksLikeUtilityReceipt,
  },
  {
    providerKey: "airtel_money",
    connectorKey: "airtel_money_sms_v1",
    channel: "sms",
    detect: speaksFor("airtel_money"),
  },
  {
    providerKey: "bank_sms",
    connectorKey: "bank_sms_v1",
    channel: "sms",
    detect: speaksFor("bank_sms"),
  },
  {
    providerKey: "mtn_momo",
    connectorKey: "mtn_momo_sms_v1",
    channel: "sms",
    detect: looksLikeMtnMomo,
  },
];

/** First matcher whose `detect` accepts the message, or `null` (unknown provider). */
export function detectProvider(
  message: string,
  sender: MessageOwner | null = null,
): DetectedProvider | null {
  const trimmed = typeof message === "string" ? message.trim() : "";
  if (!trimmed) return null;
  for (const m of PROVIDER_MATCHERS) {
    if (m.detect(trimmed, sender)) {
      return {
        providerKey: m.providerKey,
        connectorKey: m.connectorKey,
        channel: m.channel,
      };
    }
  }
  return null;
}

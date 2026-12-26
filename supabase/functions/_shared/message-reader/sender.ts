// Who sent the message, as the phone shows it at the top of the thread.
//
// Many bank messages never name their bank; the sender does ("EQUITYBANK").
// The same field holds a friend's name or number when a friend writes, so it is
// matched here once, against the providers we know, and never kept: only the
// key that comes out ("equity") is stored.
//
// A sender's name can be imitated, exactly as "Equity Bank:" can be typed at
// the start of a text. It therefore says WHO is speaking and nothing more: the
// message must still show the evidence every payment needs.

import { BANKS, type MessageOwner } from "./identity.ts";

/** "mtn_momo", "airtel_money", or a key of BANKS. */
export type SenderKey = string;

/** Extra words senders add to their name: BKeBANK, EQUITYBANK, KCB-ALERTS. */
const SUFFIX =
  "(?:e?bank(?:ing)?|rwanda|rw|plc|ltd|css|imf|alerts?|sms|info|app|mobile|online)*";
/** Names that are only the bank's when "bank" follows, or that differ. */
const COMPACT: Readonly<Record<string, string>> = {
  bank_of_kigali: "bk|bankofkigali",
  bank_of_africa: "boa|bankofafrica",
  im_bank: "i(?:&|and)?mbank|i&m",
  equity: "equity|eazzy",
  access_bank: "accessbank",
  gt_bank: "gtbank|guarantytrustbank",
  ab_bank: "abbank",
  umwalimu: "umwalimu(?:sacco)?",
};
/** Not plain "MTN" or "Airtel": they also sell airtime under those names. */
const WALLETS: Readonly<Record<string, string>> = {
  mtn_momo: "(?:mtn)?(?:momo|mobilemoney)|m-?money",
  airtel_money: "airtelmoney",
};

/** The provider a sender's name belongs to, or null: a person, or not known. */
export function senderKey(sender: unknown): SenderKey | null {
  if (typeof sender !== "string" || sender.length > 40) return null;
  const name = sender.toLowerCase().replace(/[\s._]+/g, "");
  if (!name) return null;
  const is = (pattern: string) =>
    new RegExp(`^(?:${pattern})-?${SUFFIX}$`).test(name);
  for (const [key, pattern] of Object.entries(WALLETS)) {
    if (is(pattern)) return key;
  }
  for (const [key] of BANKS) {
    if (is(COMPACT[key] ?? key)) return key;
  }
  return null;
}

/**
 * What is stored about the sender: the provider's key, or why there is none, so
 * a missing bank can be explained without keeping anybody's name. Null: an
 * older Shortcut or Android, which send no sender at all.
 */
export function senderNote(
  metadata: Record<string, unknown>,
): SenderKey | "empty" | "not_known" | null {
  if (!("sender" in metadata)) return null;
  const { sender } = metadata;
  if (typeof sender !== "string" || !sender.trim()) return "empty";
  return senderKey(sender) ?? "not_known";
}

/** A stored key back into an owner. Anything unexpected is no sender at all. */
export function ownerOfSender(key: unknown): MessageOwner | null {
  if (key === "mtn_momo" || key === "airtel_money") {
    return { provider: key, institution: null };
  }
  return typeof key === "string" && BANKS.some(([k]) => k === key)
    ? { provider: "bank_sms", institution: key }
    : null;
}

import { liveTable } from "@/features/spaces/live-words";
import { getMessages } from "@/i18n/messages";
import { formatMoney } from "@/lib/money";

import type { Person, PersonConfidence, PersonCurrency, PersonKind } from "./types";

/** Read when used, so it follows the chosen language. */
export const KIND_LABEL: Record<PersonKind, string> = liveTable(["self", "person", "merchant", "unknown"], (w, kind) => w.people.kind[kind]);

export const KIND_VARIANT: Record<PersonKind, "accent" | "positive" | "neutral"> = {
  self: "neutral",
  person: "accent",
  merchant: "positive",
  unknown: "neutral",
};

/** Why we grouped transactions this way, in plain words. Empty when there is nothing to caveat. */
export function confidenceNote(c: PersonConfidence): string | null {
  if (c === "low") return getMessages().spaces.people.lowNote;
  return null;
}

export function confidenceLabel(c: PersonConfidence): string {
  return getMessages().spaces.people.confidence[c];
}

/** "You sent RWF 10,100" / "You received RWF 5,000" / both, for one currency. */
export function flowText(c: PersonCurrency): string {
  const words = getMessages().spaces.people;
  const parts: string[] = [];
  if (c.sentMinor > BigInt(0)) parts.push(words.sent(formatMoney(c.sentMinor, c.currency)));
  if (c.receivedMinor > BigInt(0)) parts.push(words.received(formatMoney(c.receivedMinor, c.currency)));
  return parts.length ? parts.join(" · ") : words.noMoney;
}

export function personSummary(p: Person): string {
  const first = p.currencies[0];
  return getMessages().spaces.people.summary(p.displayName, KIND_LABEL[p.kind], first ? flowText(first) : null, p.txnCount);
}

/** A safe sentence for each database refusal; never raw text. */
export function friendlyPeopleError(raw: string | null | undefined): string {
  const s = raw ?? "";
  const words = getMessages().spaces.people.errors;
  if (/counterparty_merged/.test(s)) return words.merged;
  if (/merge_state_changed|split_state_changed/.test(s)) return words.changed;
  if (/split_would_empty/.test(s)) return words.wouldEmpty;
  if (/already_undone/.test(s)) return words.undone;
  if (/invalid_merge|invalid_split|invalid_counterparty/.test(s)) return words.notAllowed;
  if (/not_found/.test(s)) return words.notFound;
  return words.generic;
}

/** The Insights screen's counterparty key -> a person id, or null for a name-only group. */
export function personIdFromKey(key: string): string | null {
  return /^id:[0-9a-f-]{36}$/i.test(key) ? key.slice(3) : null;
}

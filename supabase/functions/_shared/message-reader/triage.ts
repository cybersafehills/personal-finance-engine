// What should happen with a message? Exactly one of four things:
//
//   record   it is a finished transaction and was read with certainty
//   failed   the provider says it did not happen: recorded as failed, or, when
//            the details are missing, ignored. No money moved either way
//   ask      money almost certainly moved, but not everything is certain
//   ignore   everything else: codes, offers, reminders, chats, balances...
//
// `ask` puts a red row on the person's Home, so a false alarm costs trust. The
// REASON a message was not read is no use here: an advert and a real payment
// can both be "several_amounts". A message has to earn the question: KINDS says
// what sort of message it is, and `earnsQuestion` wants the provider's proof.
//
// Money in with little proof is never asked about. A fraudster can type "You
// received 50,000 RWF", and our red row would make it look real.

import {
  ARRANGED,
  contradictsItself,
  DONE,
  FAILED,
  type Hints,
  hintsOf,
  inDoubt,
  OUTCOME_UNKNOWN,
  QUOTED_AMOUNT,
  withoutSafetyNotice,
} from "./fields.ts";
import {
  FIRST_PERSON,
  type MessageOwner,
  withoutSenderNote,
} from "./identity.ts";
import type { ReadResult } from "./read.ts";

export type AskReason =
  /** Says it succeeded and that it did not, or that nobody knows yet. */
  | "unclear_outcome"
  /** Money came back. */
  | "money_returned"
  /** A loan was paid into, or out of, the wallet. */
  | "loan"
  /** Finished, but a part of it could not be read with certainty. */
  | "unclear_details"
  /** Read well, but it fits more than one of the person's wallets. */
  | "which_wallet";

export type MessageKind =
  | "code"
  | "chat"
  | "warning"
  | "offer"
  | "request"
  | "limit_or_summary"
  | "loan_notice"
  | "loan_movement"
  | "outcome_unknown"
  | "money_returned"
  | "contradiction"
  | "not_done"
  | "not_finished"
  | "movement"
  | "other";

/** What open_message_check() stores for the person to answer. */
export type Question = {
  reason: AskReason;
  amount: number | null;
  direction: "in" | "out" | null;
  counterparty: string | null;
  occurredAt: string | null;
};

export type Triage =
  | { outcome: "record" | "failed" | "ignore"; kind: MessageKind | null }
  | { outcome: "ask"; kind: MessageKind; reason: AskReason; hints: Hints };

const words = (list: string) =>
  new RegExp(`(?<!\\p{L})(?:${list})(?!\\p{L})`, "iu");

const CODE = words(
  "otp|one[- ]time|(?:verification|confirmation|security|activation) code|code is|(?:share|use|enter) (?:this|the) (?:\\w+ )?code|code to|do not share|never share|code de (?:v[ée]rification|confirmation|s[ée]curit[ée])|ne (?:communiquez|partagez)|ntukabwire|ntugasangire",
);
const WARNING = words(
  "beware|fraud(?:sters?)?|scam(?:mers?)?|fake|claim(?:s|ing)?|lying|never call|stolen|suspicious|was this you|if (?:this was not|you did not|you did)",
);
const OFFER = words(
  "promo(?:tion)?|win|winner|won|congratulations|f[ée]licitations|jackpot|lottery|bet|offers?|discount|subscribe|eligible|qualif(?:y|ied)|get up to|up to (?:rwf|frw)|enjoy|cashback|bonus|only at|for only|as your mtn|apply|borrow|need (?:cash|money)|want to",
);
const DIAL = /\bdial\b|\*\d{3}(?:\*\d+)*#/i;
const REQUEST = words(
  "requests?|requesting|requested|approve|authori[sz]e|enter (?:your )?pin|please pay|pay your|invoice|to confirm|to complete|confirm (?:the|this|your)|reminder|rappel|scheduled|due (?:on|date|by)|overdue|was due|is due",
);
const LIMIT = words(
  "limit (?:is|for|of|has)|your (?:\\w+ )?limit|new limit|summary|total for|in total|statement|balance enquiry",
);
const LOAN = words("loans?|mokash|inguzanyo|pr[eê]t|overdraft|loan id");
const LOAN_MOVED = words(
  "repaid|repayment|disbursed|disbursement|deducted|wishyuye|(?:payment|repayment) of|loan of",
);
const REPAID = words("repaid|repayment|deducted|wishyuye");
const TIMED_OUT = words("timed out|time ?out");
const RETURNED = words(
  "revers(?:ed|al)|refund(?:ed)?|rembours[ée]e?|chargeback|returned|put back|given back|sent back|yasubijwe|asubijwe",
);
const NOT_FINISHED = words(
  "pending|processing|being processed|in progress|en cours|en attente|awaiting|will be|sera|to be (?:debited|credited|paid)|initiated|on hold|tomorrow|ejo",
);
const SUCCESS =
  /(?<!un|not |not been |pas )\b(?:successful(?:ly)?|r[ée]ussie?|byagenze neza)\b/i;

/** The sort of message, most certain "this is not a transaction" first. */
export function kindOf(rawMessage: string): MessageKind {
  const text = withoutSenderNote(
    withoutSafetyNotice(rawMessage).replace(/\s+/g, " ").trim(),
  );
  if (CODE.test(text)) return "code";
  if (WARNING.test(text) || QUOTED_AMOUNT.test(text)) return "warning";
  if (FIRST_PERSON.test(text) || text.includes("?")) return "chat";
  const failed = FAILED.test(text);
  if (LOAN.test(text)) {
    return !failed && !DIAL.test(text) && !REQUEST.test(text) &&
        !OFFER.test(text) && !NOT_FINISHED.test(text) &&
        !ARRANGED.test(text) &&
        LOAN_MOVED.test(text) && DONE.test(text)
      ? "loan_movement"
      : "loan_notice";
  }
  if (OUTCOME_UNKNOWN.test(text) || (!failed && TIMED_OUT.test(text))) {
    return "outcome_unknown";
  }
  if (contradictsItself(text)) return "contradiction";
  if (/\brefund of\b/i.test(text) && DONE.test(text)) return "money_returned";
  // "Unsuccessful... your funds have been reversed": nothing moved in the end.
  if (failed) return SUCCESS.test(text) ? "contradiction" : "not_done";
  if (OFFER.test(text)) return "offer";
  if (REQUEST.test(text)) return "request";
  if (NOT_FINISHED.test(text) || ARRANGED.test(text)) return "not_finished";
  if (RETURNED.test(text)) return "money_returned";
  if (LIMIT.test(text)) return "limit_or_summary";
  if (inDoubt(text)) {
    return SUCCESS.test(text) ? "contradiction" : "not_done";
  }
  if (DONE.test(text)) return "movement";
  return "other";
}

const NEVER_MONEY: ReadonlySet<MessageKind> = new Set([
  "code",
  "chat",
  "warning",
  "offer",
  "request",
  "limit_or_summary",
  "loan_notice",
  "not_done",
  "not_finished",
]);

/** The message hands over the code itself. */
const GIVES_CODE =
  /\b\d{4,8} is your\b|\b(?:otp|one[- ]time (?:password|pin|code)|verification code)\b[^.\d]{0,30}\b\d{4,8}\b/i;
const MOVED = words(
  "sent|paid|received|transferred|debited|credited|withdrawn|deposited|purchased|bought|charged|deducted",
);

/**
 * Certainly not a transaction: a code, an offer, a reminder. Strict on purpose,
 * because the person is told all is well: a word that something was done, a
 * reference or a balance, and it is not certain any more.
 */
export function movesNoMoney(rawMessage: string): boolean {
  if (!NEVER_MONEY.has(kindOf(rawMessage))) return false;
  // "... is your code to complete the payment": what it is for, not done yet.
  const done = GIVES_CODE.test(rawMessage) ? MOVED : DONE;
  if (done.test(rawMessage)) return false;
  const { hasReference, hasBalance } = hintsOf(rawMessage, null);
  return !hasReference && !hasBalance;
}

/** What a question needs, by kind. A kind that is not here is never asked about. */
const QUESTION: Partial<Record<MessageKind, AskReason>> = {
  outcome_unknown: "unclear_outcome",
  contradiction: "unclear_outcome",
  money_returned: "money_returned",
  loan_movement: "loan",
  movement: "unclear_details",
};

/** The question for a message that was read well but fits several wallets. */
export function whichWallet(reading: ReadResult): Question | null {
  if (!reading.ok || reading.parsed.status !== "success") return null;
  const { direction, amount_rwf, counterparty_name, occurred_at } =
    reading.parsed;
  return {
    reason: "which_wallet",
    amount: amount_rwf,
    direction: direction === "neutral" ? null : direction,
    counterparty: counterparty_name,
    occurredAt: occurred_at,
  };
}

/** The question for a message that was not read, or null: stay silent. */
export function questionFor(
  rawMessage: string,
  reading: ReadResult,
  receivedAt: string | null,
): Question | null {
  const t = triage(rawMessage, reading, receivedAt);
  if (t.outcome !== "ask") return null;
  const { amount, direction, occurredAt } = t.hints;
  // "JANE DOE 2507": the start of a masked number is not part of the name.
  const counterparty = t.hints.counterparty?.replace(/[\s\d*+]+$/, "") || null;
  return { reason: t.reason, amount, direction, counterparty, occurredAt };
}

function earnsQuestion(
  kind: MessageKind,
  hints: Hints,
  owner: MessageOwner | null,
  saysSuccess: boolean,
): boolean {
  if (hints.amount === null && kind !== "movement") return false;
  const proof = [hints.hasReference, hints.hasBalance, hints.hasOwnAccount]
    .filter(Boolean).length;
  // Nobody signed it: only money the person sent, with the provider's reference.
  if (!owner) {
    return kind === "movement" && hints.direction === "out" &&
      hints.amount !== null && hints.hasReference;
  }
  if (hints.direction === "out") return proof >= 1;
  // A bank may say only "5,000 transferred from A to B successfully". It was
  // kept and nobody would hear of it again, so the person says which way it went.
  if (
    owner.provider === "bank_sms" && hints.direction === null &&
    hints.amount !== null && hints.hasReference && saysSuccess
  ) return true;
  // In, or not known: could be typed by a stranger, so it needs two.
  return proof >= 2;
}

export function triage(
  rawMessage: string,
  reading: ReadResult,
  receivedAt: string | null,
): Triage {
  if (reading.ok) {
    return {
      outcome: reading.parsed.status === "failed" ? "failed" : "record",
      kind: null,
    };
  }
  const kind = kindOf(rawMessage);
  if (kind === "not_done") return { outcome: "failed", kind };
  const reason = QUESTION[kind];
  if (!reason) return { outcome: "ignore", kind };
  const hints = hintsOf(rawMessage, receivedAt);
  // A repayment leaves the wallet, whatever else the message says.
  if (kind === "loan_movement" && REPAID.test(rawMessage)) {
    hints.direction = "out";
  }
  return earnsQuestion(kind, hints, reading.owner, SUCCESS.test(rawMessage))
    ? { outcome: "ask", kind, reason, hints }
    : { outcome: "ignore", kind };
}

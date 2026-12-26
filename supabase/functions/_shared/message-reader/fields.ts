// The adaptive reader. The exact patterns in ingest-momo/parser.ts read the
// wordings we have seen; this reads a message by what each PART of it is, so a
// provider can reorder or reword a message and it still reads correctly.
//
// It is deterministic (no model, no network) and strict. A wrong record is
// worse than an unread message, so it returns a transaction only when there is
//   - a provider that is certain (identity.ts),
//   - a finished event: not an offer, a request, a loan notice or a reminder,
//   - exactly one amount that moved, every other amount having its own label,
//   - exactly one direction,
//   - evidence from the provider beside the amount (see `corroborated`).
// Anything else is returned as unread, with the reason.

import type {
  ParsedTransaction,
  TransactionType,
} from "../../ingest-momo/types.ts";
import { INCOMING, type MessageOwner, withoutSenderNote } from "./identity.ts";
import { receiptOf } from "./receipt.ts";

export const ADAPTIVE_READER_VERSION = "adaptive-reader-v1";

export type UnreadReason =
  | "not_a_transaction"
  | "unfinished"
  | "reversal"
  | "no_amount"
  | "several_amounts"
  | "unclear_amount"
  | "unclear_direction"
  | "unclear_status"
  | "unclear_date"
  | "too_little_evidence";

export type Reading =
  | { ok: true; transaction: ParsedTransaction }
  | { ok: false; reason: UnreadReason };

/**
 * Providers close a real alert with advice: "Not you? Call 4455." or "If you did
 * not make this transaction call 100." It says nothing about the payment.
 */
const SAFETY_NOTICE =
  /(?<=[.!;]\s*)(?:not you\?|if (?:this was )?not (?:done )?(?:by )?you\b|if you did not (?:make|do|authori[sz]e) this\b|(?:please )?(?:never|do not) share your pin\b)[^.!?]*[.!]?\s*$/i;

export function withoutSafetyNotice(rawMessage: string): string {
  return rawMessage.replace(SAFETY_NOTICE, "").trim();
}

/**
 * "Txn Des: School fees Txn Amt: ...": what the payment was for, in anybody's
 * words. "Fees" there is no fee, and "received" is no direction.
 */
const DESCRIPTION =
  /\bTxn Des(?:c(?:ription)?)?\s*:.*?(?=\s*\.?\s*(?:Txn (?:Amt|Amount|Charge|Date)|Notification Charge|Available Balance|Tx Ref)\b)/i;

// ---------------------------------------------------------------- amounts

const CUR = "(?:RWF|FRW|RWFS|RF)";
const GROUPED = "\\d{1,3}(?:[,.]\\d{3})+(?:\\.\\d{1,2})?(?!\\d)";
const PLAIN = "\\d+(?:\\.\\d{1,2})?(?!\\d)";
const EURO = "\\d{1,3}(?:\\.\\d{3})+,\\d{2}(?!\\d)";
const NUM = `(?:${EURO}|${GROUPED}|${PLAIN})`;
/** "10 000": read as one number only right after a word that introduces an amount. */
const SPACED = "\\d{1,3}(?: \\d{3})+(?:,\\d{2})?(?!\\d)";
const INTRODUCES =
  "(?:[:=]|\\b(?:de|of|sent|paid|received|balance|bal|fee|envoy[ée]e?|re[çc]u|pay[ée]|transf[ée]r[ée]|retiré|débité|crédité|transféré|solde|frais|montant|amount|ni|is|est))\\s*";

type Role = "principal" | "fee" | "balance" | "other" | "none" | "unclear";
type Money = { value: number; start: number; end: number; role: Role };

/** "5,000", "5.000", "5000.00" -> 5000. Null when it is not a clean number. */
export function toAmount(text: string): number | null {
  // French style: "175 000,00", "175.000,00".
  const t = text.trim()
    .replace(/^(\d{1,3}(?:[ .]\d{3})+),(\d{2})$/, "$1.$2")
    .replace(/(\d) (?=\d{3})/g, "$1,");
  if (/^\d{1,3}(?:[,.]\d{3})+(?:\.\d{1,2})?$/.test(t)) {
    const cents = t.match(/[,.]\d{3}(\.\d{1,2})$/)?.[1] ?? "";
    const whole = t.slice(0, t.length - cents.length).replace(/[,.]/g, "");
    return Number(whole + cents);
  }
  return /^\d+(?:\.\d{1,2})?$/.test(t) ? Number(t) : null;
}

const FEE =
  "(?:fees?|charges?|chgs?|chrgs?|commission|frais|cost|tax(?! payment)|vat|excise|levy|ikiguzi|amafaranga y['’]ikiguzi)";
const BALANCE =
  "(?:balance|bal|solde|h?asigaye(?:ho)?|h?usigaranye(?:ho)?|(?<=^|[.;|,]\\s)left(?=\\s*:)|musigaranye|remaining|remains|isigayeho|restant|ufite(?:ho)?|(?<=[.|,]\\s)wallet|umusigire|avail(?:able)?|disponible)";
const OTHER =
  "(?:limit|total|cashback|bonus|points|savings?(?! (?:account|a\\/c|acct|balance|bal\\b))|outstanding|minimum|maximum|limite|plafond|reward)";
const MOVED =
  "(?:amount|montant|umubare|sent|send|paid|pay|payment|paiement|received|transferred|transfer|transfert|withdrawn|withdrew|withdrawal|cash ?out|charged|used|moved|deducted|debit|credit|dr|cr|amt|airtime|top-?up|recharge|retrait|retiré|deposited|deposit|dépôt|debited|débité|credited|crédité|purchased|purchase|bought|envoyé|reçu|payé|wohereje|kohereza|wakiriye|yakiriye|wishyuye|wabikuje|wabikije|spent|executed|recovered|interest|vers[ée]s?|washyizwe|yashyizweho|yakuweho|yabikijweho|h?avuyeho|hashyizweho|mwakiriye|mwohereje|mwishyuye|mwabikuje|mubikuje|mwabikije|yoherejwe|yavuye|umushahara|transaction|sum|with|by|worth)";
const JOIN =
  "(?:\\s|[:=.,()-]|is|was|are|remains?|after|this|actuel|of|de|for|est|ni|now|a|an|the|account|transaction|amounting to|applied|charged|sms|ussd)*";

const has = (text: string, words: string) =>
  new RegExp(`(?<![\\p{L}])${words}(?![\\p{L}])`, "iu").test(text);

/** The words that belong to an amount: back to the last sentence end that has words after it. */
function segmentBefore(text: string): string {
  const parts = text.split(/(?<=[.;!?|])\s+|\n|(?<=\d|\))\.(?=[A-Z])/);
  for (let i = parts.length - 1; i >= 0; i--) {
    if (/\p{L}{2}/u.test(parts[i])) return parts.slice(i).join(" ");
  }
  return text;
}

function roleOf(before: string, after: string): Role {
  const segment = segmentBefore(before);
  const adjacent = (w: string) =>
    new RegExp(`(?<![\\p{L}])${w}(?![\\p{L}])${JOIN}$`, "iu").test(segment);
  // "20 RWF fee", "as a fee of", said after the amount.
  const labelledAfter = new RegExp(
    `^\\s*(?:(?:as|in|for|of|de)\\s+)?(?:a\\s+|the\\s+)?(?:transaction\\s+|transfer\\s+|service\\s+)?${FEE}(?![\\p{L}])(?!\\s*[:=])`,
    "iu",
  ).test(after);

  if (adjacent(OTHER)) return "other";
  if (adjacent(BALANCE)) return "balance";
  if (adjacent(FEE)) return "fee";
  if (labelledAfter) return "fee";
  const fee = has(segment, FEE);
  const balance = has(segment, BALANCE);
  const other = has(segment, OTHER);
  const moved = has(segment, MOVED);
  if (moved && !fee && !balance && !other) return "principal";
  // "Total debited RWF 5,150": the payment and its fee added up.
  if (moved && !fee && !balance && has(segment, "total")) return "other";
  if (balance && !fee && !other && !moved) return "balance";
  if (fee && !balance && !other && !moved) return "fee";
  if (other && !fee && !balance && !moved) return "other";
  if (!moved && !fee && !balance && !other) return "none";
  return "unclear";
}

/** Every amount in the message, or null when a number could belong to two currency words. */
export function findMoney(message: string): Money[] | null {
  const spaced = `(?<=${INTRODUCES})${SPACED}`;
  const before = [
    ...message.matchAll(
      new RegExp(
        `(?<![\\w.,]|\\*\\*)(${spaced}|${NUM})\\s?${CUR}\\b`,
        "gi",
      ),
    ),
  ].map((m) => ({
    text: m[1],
    start: m.index,
    end: m.index + m[0].length,
    word: m.index + m[0].search(new RegExp(CUR, "i")),
  }));
  const after = [
    ...message.matchAll(
      new RegExp(`(?<![a-z])${CUR}\\s?[:.]?\\s?(${NUM})(?![\\d*])`, "gi"),
    ),
  ].map((m) => ({
    text: m[1],
    start: m.index,
    end: m.index + m[0].length,
    word: m.index,
  }));

  // "SHOP 12 500 RWF", "RWF 500 200": one number or two? We do not guess.
  if (
    before.some((m) =>
      /^\d{3}(?!\d)/.test(m.text) && /\d $/.test(message.slice(0, m.start))
    ) ||
    after.some((m) =>
      /^\d{1,3}$/.test(m.text) && /^ \d{3}(?!\d)/.test(message.slice(m.end))
    )
  ) return null;

  // A currency word with a number on both sides: use the side the rest of the
  // message uses. If the message does not settle it, we do not guess.
  const words = new Set([...before, ...after].map((m) => m.word));
  const sides = [...words].map((w) => ({
    b: before.find((m) => m.word === w),
    a: after.find((m) => m.word === w),
  }));
  const onlyBefore = sides.filter((s) => s.b && !s.a).length;
  const onlyAfter = sides.filter((s) => s.a && !s.b).length;
  const both = sides.some((s) => s.a && s.b);
  if (both && (onlyBefore > 0) === (onlyAfter > 0)) return null;
  const chosen = sides.map((s) =>
    s.a && s.b ? (onlyBefore > 0 ? s.b : s.a) : (s.a ?? s.b)!
  ).sort((x, y) => x.start - y.start);

  // Labels without a currency: "Balance: 3,675", "Fee 20".
  const labelled = [
    ...message.matchAll(
      new RegExp(
        `(?<![\\p{L}])(?:${FEE}|${BALANCE})\\s*(?:[:=.]|is|of)?\\s*(${NUM})(?![\\d*/:-]|\\s?${CUR})`,
        "giu",
      ),
    ),
  ].map((m) => {
    const start = m.index + m[0].length - m[1].length;
    return { text: m[1], start, end: start + m[1].length };
  }).filter((l) => !chosen.some((c) => l.start < c.end && c.start < l.end));

  const all = [...chosen, ...labelled].sort((x, y) => x.start - y.start);
  const out: Money[] = [];
  let previousEnd = 0;
  for (const m of all) {
    const value = toAmount(m.text);
    if (value === null) return null;
    const role = roleOf(
      message.slice(previousEnd, m.start),
      message.slice(m.end),
    );
    // "-1,250": a wallet can be overdrawn, but we do not keep negative
    // balances, so the balance is unknown. No other amount may be negative.
    const at = message.indexOf(m.text, m.start);
    const minus = /(?:^|[^\w])-\s?(?:RWF\s?)?$/i.test(message.slice(0, at)) &&
      !/\s-\s$/.test(message.slice(0, at));
    const overdrawn = role === "balance" &&
      (/\b(?:overdrawn|overdraft|negative|d[ée]couvert)\b/i.test(
        message.slice(previousEnd, m.start),
      ) || /^\s?(?:DR|OD)\b/i.test(message.slice(m.end)));
    const negative = minus || overdrawn;
    out.push({
      value,
      start: m.start,
      end: m.end,
      role: !negative ? role : role === "balance" ? "other" : "unclear",
    });
    previousEnd = m.end;
  }
  return out;
}

// ------------------------------------------------------- what kind of notice

/** Never a finished movement of the person's money, whatever amounts it has. */
const NOT_A_TRANSACTION =
  /(?<!\p{L})(?:loans?|overdraft|mokash|inguzanyo|pr[eê]t|overdue|due (?:on|date)|repay|otp|one[- ]time|(?:verification|confirmation|security|activation) code|code de (?:v[ée]rification|confirmation|s[ée]curit[ée])|ne (?:communiquez|partagez)|ntukabwire|ntugasangire|umubare w['’]ibanga|do not share|promo(?:tion)?|win|winner|congratulations|f[ée]licitations|jackpot|lottery|bet|offers?|discount|subscribe|eligible|qualif(?:y|ied)|you can now|get up to|up to (?:RWF|FRW)|statement is ready|balance enquiry|your limit|limit for|new limit|beware|fraud(?:sters?)?|never share|never call|claiming|claims?|lying|scam(?:mers?)?|fake|summary|total for|in total|statement for)(?!\p{L})/iu;
const UNFINISHED =
  /(?<!\p{L})(?:pending|processing|being processed|in progress|en cours|en attente|awaiting|will be|sera|to be (?:debited|credited|paid)|scheduled|reminder|rappel|requests?|requesting|requested|approve|authori[sz]e|enter (?:your )?pin|confirm (?:the|this|your)|to confirm|to complete|please pay|invoice|if you did|initiated)(?!\p{L})/iu;
/**
 * An arrangement, not a payment: something was set up, saved or planned, so
 * money may move later. Such messages show a reference, an account and even a
 * balance, exactly as a payment does.
 */
export const ARRANGED = new RegExp(
  [
    "(?:transfers?|payments?|virement|paiement|pr[ée]l[èe]vement|standing order|ordre permanent|direct debit|mandate?t?|instruction|order|beneficiary|b[ée]n[ée]ficiaire|payee)(?!\\p{L})[^.]{0,120}(?<!\\p{L})(?:set(?=\\s*(?:up|for|[:.]))|setup|created|registered|amended|modified|activated|saved|booked|queued|submitted|lodged for|planned|programm[ée]e?|planifi[ée]e?|enregistr[ée]e?|cr[ée][ée]e?|modifi[ée]e?|activ[ée]e?|mise? en place)",
    "(?:beneficiary|b[ée]n[ée]ficiaire|payee)[^.]{0,60}(?:added|ajout[ée]e?)|added as an? (?:\\w+ )?(?:beneficiary|payee)",
    "mandate?t?|re-?scheduled|programm[ée]e?|planifi[ée]e?|pour validation|awaits?|not yet|pas encore|on hold|placed on hold|earmarked|under review|en cours|subject to",
    "(?:first|next|premi[èe]re?|prochaine?) (?:collection|payment|debit|execution|transfer|run|pr[ée]l[èe]vement|virement|[ée]ch[ée]ance)|to follow|you can (?:still )?cancel|cancel (?:it |this )?(?:before|until)|(?:once|after|when|until|unless) (?:it is |they are |you )?(?:approved?|authori[sz]ed|cleared|clearing|confirm(?:ed)?|the merchant)|will",
    "sera|seront|serez|tomorrow|demain|ejo hazaza",
    // Kinyarwanda puts the future inside the verb: "izakurwaho", "azishyurwa".
    "(?:[iaurm]|bi|ri|ya|tu|mu|ba|ha|zi|ki)?za(?:ku|gu|hi|ho|ko|vu|sh|bi|ye)\\p{L}{3,}|(?:[iaurm]|bi|ri|ya|tu|mu|ba|ha)zi(?:sh|yo)\\p{L}{3,}",
  ].map((w) => `(?<!\\p{L})(?:${w})(?!\\p{L})`).join("|"),
  "iu",
);
const KINYARWANDA =
  /(?<!\p{L})(?:konti|amafaranga|a?h?asigaye(?:ho)?|usigaranye|ufite(?:ho)?|ikiguzi|kuri|avuye|mukiriya|itariki|nimero|yawe|wawe|yanyu)(?!\p{L})/giu;
/** Verbs that say money moved, or say how; everything else is not known. */
const KNOWN_VERB =
  /^(?:[wym]?w?(?:akiriye|akiriwe|ohereje|oherejwe|ishyuye|ishyuwe|abikuje|abikijwe|abikije)|mubikuje|wahawe|waguze|(?:y|h|b|w)?ashyizwe(?:ho|mo)?|(?:y|h|b|w)?akuwe(?:ho|mo)?|(?:y|h|bi|b|ri|i|u|w)?a?vuye(?:ho|mo)?|yakaswe|u?i?[hy]injiye(?:ho)?|(?:h|y)?u?vanye|[yw]ageze(?:yo|ho)?|zagiye|aguhaye|[ym]?w?ashyize(?:ho)?|yongewe(?:ho)?|byakunze|byarangiye|umaze|[iy]a?sigaye(?:ho)?|aturutse|yongerewe(?:ho)?|yishyuwe(?:ho)?|yageze|yinjiye|yabikijwe(?:ho)?|uyakuye|ukoresheje|hakoreshejwe|binyuze|byagenze|asigaye(?:ho)?|hasigaye(?:ho)?|usigaranye|musigaranye)$/;
const PAST_VERB =
  /(?<!\p{L})(?:by|bw|cy|ry|rw|tw|mw|kw|gw|bi|bu|ki|ri|ru|tu|mu|gi|gu|ku|ka|ba|zi|z|h|y|w|u|a|i)\p{Ll}{2,}(?:ye|we|je|se|ze)(?:ho|mo|yo)?(?!\p{L})/gu;
const INFINITIVE =
  /(?<!\p{L})(?:[Kk]w|[Kk]u|[Gg]u|[Kk])(?:ohereza|ishyura|akira|bikuza|bitsa|vana|kura|shyira|tanga|riha)(?!\p{L})/u;

/**
 * Kinyarwanda says "planned", "waiting", "stopped" and "given back" inside the
 * verb, in more forms than a list of bad words can hold. So it is the other way
 * round here: every verb must be one we know as "money moved". "To send", on
 * its own, is not done either, unless it follows "umaze" (you have just).
 */
export function unknownKinyarwanda(text: string): boolean {
  const signs = new Set(
    (text.match(KINYARWANDA) ?? []).map((w) => w.toLowerCase()),
  );
  if (signs.size < 2) return false;
  const worked = /(?<!\p{L})(?:byagenze neza|byakunze|byarangiye)(?!\p{L})/iu
    .test(text);
  if (!worked && INFINITIVE.test(text.replace(/umaze ku?\p{L}+/giu, " "))) {
    return true;
  }
  // "Yari yakuwe": it HAD been taken.
  if (/(?<!\p{L})(?:yari|wari|hari|bari|byari)(?!\p{L})/iu.test(text)) {
    return true;
  }
  return (text.match(PAST_VERB) ?? []).some((v) =>
    !KNOWN_VERB.test(v) && !/^(?:yawe|wawe|yacu|yose|byose|wese)$/.test(v)
  );
}

export const REVERSAL =
  /(?<!\p{L})(?:put back|given back|sent back|revers(?:ed|al)|refund(?:ed)?|rembours[ée]e?|cancell?ed|annul[ée]e?|chargeback|returned)(?!\p{L})/iu;
// \p{L} instead of \b: \b does not count "é" as a letter, so "refusé." would
// never match.
export const FAILED =
  /(?<!\p{L})(?:failed|unsuccessful|not (?:been )?(?:successful|completed|processed|sent|paid)|did(?: not|n't) go through|declined|denied|rejected|insufficient|could(?: not|n't)|[ée]chou[ée]e?|[ée]chec|refus[ée]e?|n'a pas abouti|ntibyakunze|ntabwo byakunze|byanze|expired|expir[ée]e?|erron[ée]e?|insuffisante?s?|incorrecte?|n'(?:a|est) pas|adahagije|ntabwo)(?!\p{L})/iu;
/** The provider itself does not know whether the money moved. */
export const OUTCOME_UNKNOWN =
  /(?<!\p{L})(?:(?:outcome|status|result) (?:is )?(?:not known|unknown|unclear)|check your balance before|(?:could not|unable to) (?:be )?confirm(?:ed)?|may have been (?:deducted|debited|charged)|no response (?:was )?received|r[ée]sultat (?:inconnu|n'est pas connu)|peut-[êe]tre [ée]t[ée]|ntitwashoboye kumenya)(?!\p{L})/iu;

const UNSAID =
  /(?<!\p{L})(?:no|not|nothing|nta|never|cannot|unable|could|if|may|will|to be|aucune?|pas|n'a|n'est|n'a pas|si|sera|ntabwo|kuko)(?!\p{L})[^.;,]{0,45}|n't\b[^.;,]{0,45}/giu;
const HAPPENED =
  /(?<!\p{L})(?:completed|successful(?:ly)?|debited|deducted|you(?: have)? (?:sent|paid)|r[ée]ussie?|effectu[ée]e?|d[ée]bit[ée]e?|wohereje|wishyuye|after debit|yavuye kuri konti)(?!\p{L})/iu;
const GIVEN_BACK = /\bback\b|revers|refund|rembours|return/i;

/**
 * "FAILED" next to "your account was debited". Not a failure and not a
 * payment: only the person can say. "Was not debited" and "if it was debited"
 * do not count, nor does a failure whose money was given back.
 */
export function contradictsItself(text: string): boolean {
  return (FAILED.test(text) || NEGATED_VERB.test(text)) &&
    HAPPENED.test(text.replace(UNSAID, " ")) && !GIVEN_BACK.test(text);
}

/**
 * Kinyarwanda says "not" inside the verb: nticyakunze, ntiyoherejwe. Surnames
 * start the same way (Ntirenganya), so case matters: a verb is in small letters
 * or opens a sentence.
 */
const NEGATED_VERB = /(?<!\p{L})nti\p{Ll}+|(?:^|[.!]\s+)Nti\p{Ll}+/u;

export const DONE =
  /(?<!\p{L})(?:complete|done|debit|credit|dr|cr|charged|deducted|moved|used for|deposit|yakiriye|yohereje|yageze|yinjiye|arrived|settled|went through|successful(?:ly)?|completed|confirmed|sent|paid|received|transferred|debited|credited|withdrawn|withdrew|deposited|purchased|bought|r[ée]ussie?|effectu[ée]e?|re[çc]u|envoy[ée]e?|pay[ée]e?|retir[ée]e?|d[ée]bit[ée]e?|cr[ée]dit[ée]e?|wohereje|wakiriye|wishyuye|wabikuje|wabikije|spent|executed|processed|cleared|recovered|taken|ex[ée]cut[ée]|vers[ée]s?|washyizwe|yashyizweho|yakuweho|yabikijweho|byagenze neza)(?!\p{L})/iu;

const ANY_AMOUNT = /\b(?:RWF|FRW|RF)\s?[:.]?\s?\d|\d\s?(?:RWF|FRW|RF)\b/gi;
/** Someone quoting a message, as fraud warnings do. */
export const QUOTED_AMOUNT =
  /(?<!\w)["“”'‘«][^"“”'’»]{0,80}(?:(?:RWF|FRW|RF)\s?\d|\d\s?(?:RWF|FRW|RF)\b)[^"“”'’»]{0,80}["“”'’»](?!\w)/i;
const UNPLACED_FEE =
  /\b(?:and|plus|incl(?:uding|\.)?|et|dont)\s+(?:(?:RWF|FRW|RF)\s?)?\d[\d,.]*\s?(?:(?:RWF|FRW|RF)\s)?(?:\w+\s)?(?:fees?|charges?|frais|commission|tax)\b|\b(?:incl(?:uding|\.|usive of)?|dont)\s+(?:\w+\s)?(?:fees?|charges?|frais|tax)\b|\b(?:incl(?:uding|usive of)?\.?|dont)\s[^.]{0,40}\b(?:fees?|charges?|frais|tax|vat|tva|commission)\b/i;

// --------------------------------------------------------------- direction

const ACCOUNT = "(?:account|a\\/?c|wallet|card|compte|konti)";
const IN: readonly RegExp[] = [
  // The title of an alert. "Beneficiary account credited" is not this.
  /\balert(?: notification)?\s*[-:]\s*account credited\b/i,
  /^\W*(?:money )?received\b/i,
  /\bmoney received\b/i,
  /\bcredit\b(?! (?:card|limit|score))/i,
  /\bcr (?=(?:alert|RWF|FRW|RF)\b)/i,
  /\d cr\b/i,
  /\b(?:deposit|received) (?=(?:RWF|FRW|RF)\b)/i,
  /\b(?:moved|deposited|credited)\b[^.]{0,30}\b(?:in)?to your\b/i,
  /\b(?:arrived|landed|come) in(?:to)? your\b/i,
  /\b(?:funds|payment|transfer|salary) received\b(?! by)/i,
  /\bcash deposit\b/i,
  /\bdeposit of\b[^.]{0,40}\bto your\b/i,
  /\bkonti yawe\b[^.]{0,40}\b(?:yakiriye|yishyuweho)\b/i,
  /\byou(?:'ve| have)?(?: successfully)? received\b/i,
  new RegExp(
    `\\b(?:sent|transferred|paid|deposited|added)\\s+(?:in)?to your\\b`,
    "i",
  ),
  new RegExp(
    `\\byour\\b[^.]{0,50}\\b${ACCOUNT}\\b[^.]{0,50}\\bcredited\\b`,
    "i",
  ),
  /\bcredited (?:to|with|into|on)\b/i,
  /\b(?:has )?sent you\b/i,
  /\byou(?: have)?(?: successfully)? deposited\b/i,
  /\b(?:cash )?deposit of\b/i,
  /\bvous avez re[çc]u\b/i,
  /\bvotre compte\b[^.]{0,50}\bcr[ée]dit[ée]/i,
  /\bwakiriye\b/i,
  /\bwabikije\b/i,
  // Anything put INTO the person's own account, in whatever words.
  /\b(?:lodged|added|made|posted|now available|available|paid|cleared|washyizwe)\b[^.]{0,40}\b(?:in|into|to|on|kuri)\s+(?:your\s+)?(?:[a-z]+\s+)?(?:account|a\/c|acct|konti yawe)\b/i,
  /(?:^|[.:|]\s*)(?:a\/c|acct?|account)\b\s*[\dx*]+\s+(?:has been |was |is )?credited\b/i,
  /\bcredited\s+to\s+(?:a\/c|acct?|account)\b/i,
  /\byour\b[^.]{0,20}\baccount\b[^.]{0,20}\bhas received\b/i,
  /\b(?:cheque|check) deposit\b/i,
  /\binward (?:rtgs|transfer|payment|eft)\b/i,
  /\bkonti yawe\b[^.]{0,40}(?:yashyizweho|yabikijweho|yongereweho)\b/i,
];
const OUT: readonly RegExp[] = [
  /^\W*(?:sent|paid|withdrawn)\b/i,
  /[.|:]\s*(?:sent|paid|withdrawn) (?=(?:RWF|FRW|RF|\d))/i,
  /\bdebit\b(?! card)/i,
  /\bdr (?=(?:alert|RWF|FRW|RF)\b)/i,
  /\d dr\b/i,
  /\bmoney sent\b/i,
  /\bhas left your\b/i,
  /\bcard\b[^.]{0,30}\bused (?:for|at)\b/i,
  /\bretrait de\b/i,
  /\bmoved to your\b[^.]{0,30}\bbank\b/i,
  /\b(?:was|been) (?:charged|used for|deducted)\b/i,
  /\b(?:withdrawn|deducted|moved) from\b/i,
  /\bcash ?out\b/i,
  /\btransfer complete\b/i,
  /\b(?:airtime|data|bundle)\b[^.]{0,20}\b(?:top-?up|purchase|recharge)\b/i,
  /\brecharge successful\b/i,
  /\b(?:merchant|marchand)\s*:/i,
  /\bpaiement r[ée]ussi\b/i,
  /\byou(?:'ve| have)?(?: successfully)? (?:sent|paid|transferred|bought|purchased|withdrawn|withdrew)\b/i,
  /\byou have\b[^.]{0,120}\bwithdrawn\b/i,
  // MTN's wording for a merchant that takes the payment itself.
  /\btransaction (?:of|with amount)\b[^.]{0,120}\b(?:by|for)\b/i,
  /\byour (?:payment|transfer|purchase|withdrawal|bill payment)\b/i,
  /\b(?:payment|purchase|transfer|withdrawal) of\b/i,
  /\b(?:transferred|sent|paid) (?:successfully )?to (?!your\b)/i,
  /\bdebited\b/i,
  /\bvous avez (?:envoy[ée]|pay[ée]|transf[ée]r[ée]|retir[ée]|achet[ée])/i,
  /\bvotre (?:paiement|transfert|achat|retrait)\b/i,
  /\bvotre compte\b[^.]{0,50}\bd[ée]bit[ée]/i,
  /\b(?:wohereje|wishyuye|wabikuje|waguze)\b/i,
  // Anything taken OUT of the person's own account, in whatever words.
  /\b(?:taken|recovered|collected|executed|sent|paid)\b[^.]{0,30}\bfrom (?:your )?(?:[a-z]+ )?(?:account|a\/c|acct)\b/i,
  /\b(?:payment|transfer)\b[^.]{0,80}\bfrom (?:your )?(?:account|a\/c|acct)\b/i,
  /\bcharged to your\b/i,
  /\bdrawn on your\b/i,
  /\btook\b[^.]{0,30}\bfrom your\b/i,
  /\byou(?:'ve| have)? (?:just )?spent\b/i,
  /\b(?:paiement par carte|pr[ée]l[èe]vement de)\b/i,
  /\b(?:atm|cash) wdl\b/i,
  /\bdepuis votre compte\b/i,
  /\bkonti yawe\b[^.]{0,40}\b(?:yakuweho|yavuyeho|yakaswe)\b/i,
];
const RECEIVED_WORD =
  /(?<!\p{L})(?:(?:has |have |'ve )?received|credited|incoming|sent you|paid you|re[çc]u|cr[ée]dit[ée]|wakiriye|yakiriye|mwakiriye)(?!\p{L})/iu;
const PAID_WORD =
  /(?<!\p{L})(?:debited|withdrawn|withdrew|you(?: have|'ve)?(?: successfully)? (?:sent|paid|transferred|bought)|vous avez (?:envoy[ée]|pay[ée]|retir[ée])|d[ée]bit[ée]|wohereje|wishyuye|wabikuje)(?!\p{L})/iu;
/** Said from someone else's side: which way the money went is not certain. */
const OTHER_SIDE =
  /\breceived (?:by|your)\b|\byour (?:payment|transfer) (?:has been |was )?received\b|\b(?:payment|transfer) (?:has been |was )?received from\b/i;

/**
 * Plainer words, used only when no full sentence settled it, the provider gives
 * the balance, and only one side has a word: "Cash withdrawal RWF 35,000".
 */
const PLAIN_IN =
  /\b(?:deposit(?:ed)?|cash[- ]?in|transfer received|money received|salary|been paid|interest|versement|you have (?:got|received)|account\b[^.]{0,30}\breceived|(?:transferred|added|given|sent)\b[^.]{0,30}\bto (?:you\b|your (?:account|wallet|momo))|umushahara|umaze guhabwa|yoherejwe kuri konti yawe|mwakiriye|mwabikije|hashyizweho|hashyizwemo|yashyizwe kuri konti|wahawe|cr\b(?=[^.|]{0,20}\d))\b/i;
const PLAIN_OUT =
  /\b(?:withdrawal|cash(?:ed)?[- ]?out|purchase|spent|paid (?:to|at|by card|from)|bill paid|thank you for paying|payment (?:to|receipt)|bank transfer|transfer (?:confirmed|to (?!you)|successful)|transferred from your|out of your|has left|virement [ée]mis|en faveur de|umaze (?:kwishyura|kohereza)|kwishyura|kohereza|mwohereje|mwishyuye|mwabikuje|mubikuje|yoherejwe kuri(?! konti yawe)|h?avuyeho|yavuye kuri konti|yakuwe|paiement|retrait|transfert de)\b/i;

function plainDirection(text: string): "in" | "out" | null {
  if (OTHER_SIDE.test(text)) return null;
  const incoming = PLAIN_IN.test(text), outgoing = PLAIN_OUT.test(text);
  if (incoming === outgoing) return null;
  return incoming ? "in" : "out";
}

/** Something went wrong or did not happen, in words we do not know well. */
const DOUBT =
  /(?<!\p{L})(?:refused|not|error|bounced|dropped|stopped|unchanged|nothing|sorry|wrong|tried to|unable|blocked|on hold|cannot|can't|couldn't|didn't|wasn't|ntibya\w*|nta(?!\s+kiguzi)|n'a pas|pas [ée]t[ée]|inconnue?|unknown|timed out|time ?out|d[ée]lai|if your|si votre|yanze|yanzwe)(?!\p{L})/iu;

export const inDoubt = (text: string): boolean =>
  DOUBT.test(text) || NEGATED_VERB.test(text);

function directionOf(text: string): "in" | "out" | null {
  if (OTHER_SIDE.test(text)) return null;
  // "transferred to your account" also contains the outgoing words, so what is
  // read as incoming is taken out before looking for outgoing.
  let rest = text;
  let incoming = false;
  for (const r of IN) {
    if (r.test(rest)) {
      incoming = true;
      rest = rest.replace(new RegExp(r.source, "gi"), " ~ ");
    }
  }
  const outgoing = OUT.some((r) => r.test(rest));
  if (incoming === outgoing) return null;
  return incoming ? "in" : "out";
}

// -------------------------------------------------------------------- date

const MONTHS: Record<string, number> = {
  jan: 1,
  feb: 2,
  fev: 2,
  mar: 3,
  apr: 4,
  avr: 4,
  may: 5,
  mai: 5,
  jun: 6,
  juin: 6,
  jul: 7,
  juil: 7,
  aug: 8,
  aou: 8,
  sep: 9,
  oct: 10,
  nov: 11,
  dec: 12,
};
const TIME =
  "(?:\\s*(?:,|at|a|à|T|saa|-)?\\s*(\\d{1,2}):(\\d{2})(?::(\\d{2}))?(?:\\.\\d+)?\\s*(am|pm)?\\s*(Z|[+-]\\d{2}:?\\d{2})?(?![\\d:]))?";
const DAY_MS = 86_400_000;
const pad = (n: number) => String(n).padStart(2, "0");

function kigali(
  y: number,
  mo: number,
  d: number,
  h: number,
  mi: number,
  s: number,
  zone = "+02:00",
): string | null {
  const check = new Date(Date.UTC(y, mo - 1, d));
  if (
    check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 ||
    check.getUTCDate() !== d || h > 23 || mi > 59 || s > 59
  ) return null;
  return `${y}-${pad(mo)}-${pad(d)}T${pad(h)}:${pad(mi)}:${pad(s)}${zone}`;
}

type When = { at: string; from: "message" | "message_day" | "received" };

/** When it happened. "unclear" when the message gives a date that cannot be right. */
function findDate(
  message: string,
  receivedAt: string | null,
): When | "unclear" | null {
  const received = receivedAt ? Date.parse(receivedAt) : NaN;
  const known = Number.isFinite(received);
  let ymd: [number, number, number][] = [];
  let time: (string | undefined)[] = [];

  const iso = message.match(
    new RegExp(
      `(?<!\\d)(20\\d{2})[-/.](\\d{1,2})[-/.](\\d{1,2})(?!\\d)${TIME}`,
      "i",
    ),
  );
  const named = message.match(
    new RegExp(
      `(?<!\\d)(\\d{1,2})(?:st|nd|rd|th)?[-/. ]([a-zéû]{3,9})\\.?[-/., ]\\s?(20\\d{2}|\\d{2})(?!\\d)${TIME}`,
      "i",
    ),
  );
  const monthFirst = message.match(
    new RegExp(
      `(?<![a-z])([a-z]{3,9})\\.? (\\d{1,2})(?:st|nd|rd|th)?,? (20\\d{2})(?!\\d)${TIME}`,
      "i",
    ),
  );
  const monthOf = (word: string) => {
    const key = word.toLowerCase().normalize("NFD").replace(/[^a-z]/g, "");
    return MONTHS[key.slice(0, 4)] ?? MONTHS[key.slice(0, 3)];
  };
  const dmy = message.match(
    new RegExp(
      `(?<!\\d)(\\d{1,2})[-/.](\\d{1,2})[-/.](20\\d{2}|\\d{2})(?!\\d)${TIME}`,
      "i",
    ),
  );
  // "Mon Dec 07 14:00:36 CAT 2026": the year stands after the time.
  const yearLast = message.match(
    /(?<![a-z])([a-z]{3}) (\d{1,2}) (\d{1,2}):(\d{2}):(\d{2}) CAT (20\d{2})(?!\d)/i,
  );
  // "12/7/26, 4:26 PM" is how a system set to American English writes 7 December.
  const american = /(?<!\d)\d{1,2}\/\d{1,2}\/\d{2}, \d{1,2}:\d{2} [AP]M\b/
    .test(message);
  const year = (v: string) => (v.length === 2 ? 2000 + Number(v) : Number(v));
  if (yearLast && monthOf(yearLast[1])) {
    ymd = [[Number(yearLast[6]), monthOf(yearLast[1]), Number(yearLast[2])]];
    time = yearLast.slice(3, 6);
  } else if (iso) {
    ymd = [[Number(iso[1]), Number(iso[2]), Number(iso[3])]];
    time = iso.slice(4);
  } else if (named && monthOf(named[2])) {
    ymd = [[year(named[3]), monthOf(named[2]), Number(named[1])]];
    time = named.slice(4);
  } else if (monthFirst && monthOf(monthFirst[1])) {
    ymd = [[
      Number(monthFirst[3]),
      monthOf(monthFirst[1]),
      Number(monthFirst[2]),
    ]];
    time = monthFirst.slice(4);
  }
  if (ymd.length === 0 && dmy) {
    const y = year(dmy[3]);
    // Rwanda writes the day first; the other order is considered only when it
    // is the one that fits the time the phone received the message.
    ymd = [[y, Number(dmy[2]), Number(dmy[1])], [
      y,
      Number(dmy[1]),
      Number(dmy[2]),
    ]];
    if (american) ymd.reverse();
    time = dmy.slice(4);
  }
  if (ymd.length === 0) {
    return known
      ? { at: new Date(received).toISOString(), from: "received" }
      : null;
  }

  const [hh, mm, ss, half, zoneRaw] = time;
  let hour = hh === undefined ? 12 : Number(hh);
  if (half) {
    if (hour < 1 || hour > 12) return "unclear";
    hour = (hour % 12) + (half.toLowerCase() === "pm" ? 12 : 0);
  }
  const zone = zoneRaw
    ? zoneRaw.toUpperCase() === "Z"
      ? "Z"
      : zoneRaw.replace(/^([+-]\d{2}):?(\d{2})$/, "$1:$2")
    : "+02:00";
  const readings = ymd
    .map(([y, mo, d]) =>
      kigali(y, mo, d, hour, Number(mm ?? 0), Number(ss ?? 0), zone)
    )
    .filter((v): v is string => v !== null);
  if (readings.length === 0) return "unclear";
  const near = (at: string) =>
    Math.abs(Date.parse(at) - received) <= 3 * DAY_MS;
  const at = known ? readings.find(near) ?? readings[0] : readings[0];

  if (known) {
    // Later than the message itself: planned, not done. Clocks may differ a bit.
    const today = new Date(received + 2 * 3_600_000).toISOString().slice(0, 10);
    if (
      hh === undefined
        ? at.slice(0, 10) > today
        : Date.parse(at) - received > 2 * 3_600_000
    ) return "unclear";
    if (hh === undefined) {
      // Only the day: use the phone's time if it is the same day.
      if (at.startsWith(today)) {
        return { at: new Date(received).toISOString(), from: "received" };
      }
    }
  }
  return { at, from: hh === undefined ? "message_day" : "message" };
}

// --------------------------------------------------------------- reference

/** Labels of an id the provider gives out once, strongest first. */
const STRONG_ID: readonly RegExp[] = [
  /\bEvent\s?#\s*:\s*([A-Z0-9][A-Z0-9./-]*)/i,
  /\bFinancial Transaction Id\s*[:.#-]*\s*([A-Z0-9][A-Z0-9./-]*)/i,
  /\b(?:Transaction|Trans|Txn|Tx|T)\.?\s?(?:ID|No|Number|Ref|Reference)\.?\s*[:.#-]*\s*([A-Z0-9][A-Z0-9./-]*)/i,
  /\bFT\s?Id\s*[:.#-]*\s*([A-Z0-9][A-Z0-9./-]*)/i,
  /\b(?:Receipt|Re[çc]u)\s?(?:No|Number|ID)?\.?\s*[:.#-]+\s*([A-Z0-9][A-Z0-9./-]*)/i,
];
const BARE_ID: readonly RegExp[] = [
  /(?<!agent |meter |client |customer |user |till |student |merchant )\bID(?: Trans(?:action)?)?\s*[:.#-]*\s*([A-Z0-9][A-Z0-9./-]*\d)/i,
  /\btransaction\s+(\d{8,})/i,
  /\b(?:nomero|num[ée]ro)\s*[:.#-]*\s*(\d{8,})/i,
];
const WEAK_ID =
  /\b(?:Ref(?:erence)?|R[ée]f(?:[ée]rence)?|Txn|Receipt)\s?(?:No|Number)?\.?\s*[:.#-]*\s*([A-Z0-9][A-Z0-9./-]*)/i;

/** A core-banking reference: given out once, however few of its signs are digits. */
const BANK_ID = /^FT(?:CM)?\d{5}[A-Z0-9]{4,}$/;

const digits = (s: string) => s.replace(/\D/g, "").length;
const tidyId = (s: string) => s.replace(/[./-]+$/, "");

function findReference(
  message: string,
): { unique: string | null; any: string | null } {
  for (const r of STRONG_ID) {
    const id = tidyId(message.match(r)?.[1] ?? "");
    // Short ids can repeat, and a repeated id would hide a real transaction.
    if (id.length >= 6 && digits(id) >= 4) return { unique: id, any: id };
  }
  for (const r of BARE_ID) {
    const id = tidyId(message.match(r)?.[1] ?? "");
    if (id.length >= 8 && digits(id) >= 6) return { unique: id, any: id };
  }
  const weak = tidyId(message.match(WEAK_ID)?.[1] ?? "");
  if (weak && digits(weak) > 0) {
    return {
      unique: BANK_ID.test(weak) || (weak.length >= 8 && digits(weak) >= 6)
        ? weak
        : null,
      any: weak,
    };
  }
  return { unique: null, any: null };
}

// ------------------------------------------------------------ counterparty

const PHONE =
  "(?:\\+?250|0)?7[2389]\\d{7}|(?<!\\p{L})\\+?\\d{0,6}[*xX]{2,}(?:[*xX-]*\\d{2,6})(?!\\d)|(?<!\\d)\\d{4}\\.{2,}\\d{4}(?!\\d)";
const STOP =
  "(?=\\s*(?:$|,\\d|[.;|(]\\s|[.;|]$|\\(|,\\s|\\s(?:on|at|le|ku wa)\\s+\\d|\\s(?:en faveur de|sur votre|in your|nti\\p{L}+)\\b|\\s(?:on|at)\\s+[a-z]{3}\\s?\\d|\\s(?:was|has|is|have)\\s|\\s(?:ref|r[ée]f|fee|frais|charges?|bal|balance|solde|txn|tid|transaction|trans|via|using|from your|to your|on your|into|a\\/c|as|kuri|tariki|avuye|uvanye|till|with token|reference|completed|successfully|successful|for|pour|date|time|depuis|paid|with (?:your )?card|binyuze|\\*+\\d+|ukoresheje|uyakuye|uyashyira|\\d{1,2}[-/.]\\d{1,2}[-/.]\\d{2,4}|yashyizweho|washyizwe|konti|ku ishami|ku itariki|ku|paid from|taken from|of (?:rwf|frw|\\d)|and (?:fees?|charges?|commission))\\b))";

/** Words that say how or where, not who. Better no name than a false one. */
const NOT_A_NAME =
  /^(?:\d{1,2}[:h]\d{2}|self|airtime|konti|konti yawe|konti uyashyira|konti yawe.*|no|(?:bank to )?wallet(?: transfer)?|telefoni|momo|mtn|airtel(?: money)?|account|(?:.* )?(?:atm\b.*|account|a\/c|wallet|branch))$/i;

function findCounterparty(
  message: string,
  direction: "in" | "out",
): {
  name: string | null;
  reference: string | null;
  institution: string | null;
} {
  const label = direction === "in"
    ? "(?:from|sender|de la part de|(?<!agence )de|par|bivuye kuri|ivuye kuri|avuye kuri|uvuye kuri|avuye kwa|yoherejwe na|na(?= [A-Z]{2})|by(?! order))"
    : "(?:to|at|à|chez|in favou?r of|au profit de|en faveur de|via (?:[a-z&]+ )?agent|kuri|kwa|(?<=transaction of [^a-z]{1,16}RWF )by)";
  const labelled = direction === "in"
    ? "(?:from|sender|by order of|donneur d.ordre|remitter|payer|exp[ée]diteur)"
    : "(?:merchant|marchand|biller|recipient|payee|beneficiary|b[ée]n[ée]ficiaire)";
  const candidates = [
    // "Merchant: NAME", "From: NAME |"
    ...message.matchAll(
      new RegExp(`(?<!\\p{L})${labelled}\\s*:\\s*(.+?)(?=\\s*[.|;,])`, "giu"),
    ),
    // "NAME has sent you"
    ...(direction === "in"
      ? message.matchAll(
        /(?:^|[.!:]\s*)([^.!:]{3,60}?)\s+(?:has )?sent you\b/giu,
      )
      : []),
    ...message.matchAll(
      new RegExp(`(?<!\\p{L})${label}\\s+(.+?)${STOP}`, "giu"),
    ),
  ];
  for (const m of candidates) {
    let name = m[1].trim();
    if (/^(?:your|votre|the|\d{4}-)/i.test(name)) continue;
    const following = message.slice(
      m.index + m[0].length,
      m.index + m[0].length + 24,
    );
    const phone = name.match(new RegExp(PHONE, "u"))?.[0] ??
      following.match(
        new RegExp(`^\\s*\\(\\s*(${PHONE}|[*xX\\d]{6,})\\s*\\)`, "u"),
      )
        ?.[1] ??
      null;
    name = name.replace(new RegExp(PHONE, "gu"), " ").replace(/[()]/g, " ")
      .replace(/\s+/g, " ").replace(/^[\s,.:-]+|[\s,.:-]+$/g, "");
    // "to agent NAME", "to your friend on MTN MoMo": keep the name, not the network.
    name = name.replace(/^(?:an? |the )?(?:agent|merchant)\s+/i, "")
      .replace(
        /^(?:an? )?(?:mtn|airtel)\b[^,]*?\b(?:wallet|number|account|customer|transfer to|user)\b[\s,]*(?:of\s+)?/i,
        "",
      ).replace(/\s+on\s+(?:mtn|airtel)\b.*$/i, "").trim();
    let institution: string | null = null;
    const at = name.match(/^(.+)\s(?:at|chez)\s(.+)$/i);
    if (at) [name, institution] = [at[1], at[2]];
    const account = name.match(/^(.*?)\s*(\d{5,})$/);
    let reference = phone;
    if (account) {
      name = account[1].trim();
      reference ??= account[2];
    }
    const usable = !NOT_A_NAME.test(name) && /\p{L}{2}/u.test(name) &&
      name.length <= 60 &&
      name.split(" ").length <= 9 &&
      !new RegExp(`\\b${CUR}\\b`, "i").test(name);
    if (usable || reference) {
      return { name: usable ? name : null, reference, institution };
    }
  }
  return { name: null, reference: null, institution: null };
}

function typeOf(
  text: string,
  direction: "in" | "out",
  otherInstitution: boolean,
): TransactionType {
  if (direction === "in") {
    return /\b(?:deposit(?:ed)?|d[ée]p[ôo]t|wabikije)\b/i.test(text)
      ? "cash_deposit"
      : "money_received";
  }
  if (
    /\b(?:airtime|bundles?|data pack|credit d'appel|ama-?inite)\b/i.test(text)
  ) {
    return "airtime";
  }
  if (
    /\b(?:withdraw(?:n|al)|withdrew|retrait|retir[ée]|wabikuje|cash ?out)\b/i
      .test(text)
  ) {
    return "cash_withdrawal";
  }
  // "Your payment ... to NAME at Airtel" is money sent to a person elsewhere.
  if (otherInstitution) return "send_money";
  if (
    /\b(?:paid|payment|purchased?|bought|paiement|pay[ée]|achat|wishyuye|waguze|spent|card)\b/i
      .test(text)
  ) {
    return "merchant_payment";
  }
  if (
    /\b(?:sent|transferred|transfer|envoy[ée]|transf[ée]r[ée]|transfert|wohereje)\b/i
      .test(text)
  ) {
    return "send_money";
  }
  return "other";
}

/**
 * What the message itself says about WHICH account it is. wallet.ts weighs it.
 */
export type WalletClues = {
  /** The person's own account, as shown. Not a card: a card has its own number. */
  account: string | null;
  /** The other side's bank account. Never the wallet the money left. */
  otherAccount: string | null;
  /** What the account held just before this payment, and when it happened. */
  before: number | null;
  direction: "in" | "out" | null;
  occurredAt: string | null;
};

export const NO_CLUES: WalletClues = {
  account: null,
  otherAccount: null,
  before: null,
  direction: null,
  occurredAt: null,
};

/** A number shown for the other side that is a bank account, not a phone. */
function asAccount(reference: string | null): string | null {
  if (!reference || /^(?:\+?250|0)?7[2389*xX]/.test(reference)) return null;
  // "0*****1234": ten characters starting with 0 is a phone number.
  if (/^0[\d*xX]{9}$/.test(reference) || /^0[*xX]+\d+$/.test(reference)) {
    return null;
  }
  return /\d{3,}$/.test(reference) ? reference : null;
}

export function cluesOf(
  rawMessage: string,
  parsed: ParsedTransaction | null,
): WalletClues {
  if (!parsed || parsed.direction === "neutral") {
    return { ...NO_CLUES, account: ownEnding(rawMessage) };
  }
  const { direction, amount_rwf, fee_rwf, balance_after_rwf } = parsed;
  return {
    account: ownEnding(rawMessage, direction),
    otherAccount: asAccount(parsed.counterparty_reference),
    before: balance_after_rwf === null || parsed.status !== "success"
      ? null
      : balance_after_rwf +
        (direction === "out" ? amount_rwf + fee_rwf : -amount_rwf),
    direction,
    occurredAt: parsed.occurred_at,
  };
}

const OWN_CARD =
  /\b(?:your|votre)\b[^.]{0,30}?\b(?:card|carte)\b[^\dxX*]{0,20}[\dxX*]/i;

const SHOWN_ACCOUNT =
  /(?<!\p{L})(?:accounts?|ac(?:ct?)?|a\/c|compte|konti|numero|number)(?!\p{L})(?:\s+(?:yawe|yanyu|yanjye|n[°o.]\.?|number|numero|ya\s+\p{L}+))?\s*[:.]?\s*(?:(?:ending|irangira|(?:se )?terminant|finissant)\s+(?:in |with |by |na |par )?(\d{3,})|((?:[\dxX*]+-?)*(?:[xX*]{2,}|\*|\.{2,3})[\dxX*-]*\d{2,}))/giu;
/** Every partly hidden number, whatever stands in front of it. */
const ANY_HIDDEN = /(?:\d+-?)?(?:[xX*]{2,}|(?<![\w*])\*|\.{2,3})-?\d{2,}/g;
const FROM_WORDS =
  "from|sender|remitter|payer|by order of|donneur d.ordre|debited|debit|uvuye kuri|avuye kuri|uyakuye kuri|bikuwe kuri|avuye kwa|yavuye kuri|kuva kuri|yoherejwe na|depuis|drawn on|taken from";
const TO_WORDS =
  "to|into|in|credited|credit|beneficiary|recipient|payee|kuri|vers|sur votre|au profit de|en faveur de|in favou?r of|drawn to";

/**
 * Which side of the payment is each account number on? The words in front of it
 * say: "your", or, once the direction is known, "from" and "to". A number that
 * could be on either side is on neither.
 */
export function accountsShown(
  rawMessage: string,
  direction: "in" | "out",
): { own: string | null; other: string | null } {
  const receipt = receiptOf(rawMessage);
  if (receipt) {
    return receipt.direction === direction
      ? { own: receipt.own, other: receipt.other }
      : { own: null, other: null };
  }
  const text = withoutSenderNote(rawMessage.replace(/\s+/g, " "));
  const own = new Set<string>();
  const other = new Set<string>();
  const unplaced = new Set<string>();
  let previousEnd = 0;
  for (const m of text.matchAll(SHOWN_ACCOUNT)) {
    const number = m[1] ?? m[2];
    // A sentence end does not hide "Sender NAME, Bank a/c 1234" or "To: a/c".
    const before = text.slice(Math.max(previousEnd, m.index - 70), m.index);
    previousEnd = m.index + m[0].length;
    const yours = /(?:your|votre)\s+(?:\p{L}+\s+){0,2}$/iu.test(before) ||
      /^konti (?:yawe|yanyu)/i.test(m[0]);
    const last = [
      ...before.matchAll(
        new RegExp(
          `(?<!\\p{L})(?:(${FROM_WORDS})|(${TO_WORDS}))(?!\\p{L})`,
          "giu",
        ),
      ),
    ].at(-1);
    // "Retrait sur votre compte", "kuri konti yawe havuyeho": these words also
    // say where it happened, so they do not point at someone else's account.
    // "Kuri ATM ya Kicukiro, konti ...": the word belongs to the machine.
    const loose = last && direction === "out" &&
      /^(?:kuri|sur votre)$/i.test(last[0]) &&
      (yours || /^sur/i.test(last[0]) ||
        /\b(?:ATM|GAB|DAB|agent|ishami)\b/i.test(before.slice(last.index)));
    const side = last && !loose ? (last[1] ? "from" : "to") : null;
    const ownSide = direction === "in" ? "to" : "from";
    // "Charged to your account" takes money out of it.
    if (direction === "out" && /charged to (?:your )?$/i.test(before)) {
      own.add(number);
      continue;
    }
    if (side && side !== ownSide) other.add(number);
    // "Prélèvement sur le compte": "sur" is where it happens, not where it goes.
    else if (yours || side === ownSide) own.add(number);
    else unplaced.add(number);
  }
  // "A/C XXXX3391" standing alone is the account the message is about.
  // Only when no other account is shown: with two, it could be either one's.
  if (
    own.size === 0 && unplaced.size === 1 && other.size === 0 &&
    (text.match(ANY_HIDDEN) ?? []).length === 1
  ) own.add([...unplaced][0]);
  const only = (s: Set<string>) => s.size === 1 ? [...s][0] : null;
  return { own: only(own), other: only(other) };
}

/**
 * No verb we know, but the message says where its account stands: money went
 * "from your a/c" or "into acct". Both, or neither: not known.
 */
function accountSide(message: string): "in" | "out" | null {
  if (OTHER_SIDE.test(message) || !DONE.test(message)) return null;
  const own =
    "(?:(?:your|votre)\\s+(?:\\p{L}+\\s+){0,2})?(?:account|acct?|a\\/c|compte)(?!\\p{L})";
  const left = new RegExp(`(?<!\\p{L})(?:from|depuis|drawn on)\\s+${own}`, "iu")
    .test(message);
  const entered = new RegExp(
    `(?<!\\p{L})(?:into\\s+${own}|sur\\s+votre\\s+compte|(?:to|in)\\s+your\\s+(?:\\p{L}+\\s+){0,2}(?:account|acct?|a\\/c)(?!\\p{L}))`,
    "iu",
  ).test(message);
  return left === entered ? null : left ? "out" : "in";
}

/** The person's own account number as shown. A card's number is not it. */
export function ownEnding(
  rawMessage: string,
  direction: "in" | "out" | null = null,
): string | null {
  if (OWN_CARD.test(rawMessage.replace(/\s+/g, " "))) return null;
  return direction
    ? accountsShown(rawMessage, direction).own
    : ownAccountDigits(rawMessage);
}

/** The end of the person's own account as the message shows it ("a/c **1234"). */
export function ownAccountDigits(message: string): string | null {
  const receipt = receiptOf(message);
  if (receipt) return receipt.own;
  const text = withoutSenderNote(message.replace(/\s+/g, " "));
  const number = "((?:[\\dxX*]+[- ]?)*\\d{2,})";
  return text.match(
    new RegExp(
      `\\b(?:your|votre|konti|ikarita)\\b[^.]{0,30}?\\b(?:account|acct|a/?c|card|compte|carte|yawe)\\b[^\\dxX*]{0,20}${number}`,
      "i",
    ),
  )?.[1] ??
    // Alert style: "Acct ***2067". Only when partly hidden, and not "to A/C".
    text.match(
      /(?<!\bto )\b(?:ac(?:ct?)?|a\/c|account)\b\s*[:.]?\s*(?=[\dxX-]*[*xX]{2})((?:[\dxX*]+-?)*\d{2,})/i,
    )?.[1] ??
    // "Account ending 270", when no other bank is named in front of it.
    text.match(
      /(?:^|[.:,]\s*|\b(?:your|to|into|in|from)\s+)(?:account|acct|a\/c)\s+(?:no\.?\s+)?ending\s+(?:in\s+|with\s+)?(\d{3,})/i,
    )?.[1] ?? null;
}

/** What could be made out, to help a person who is asked about the message. Never recorded as is. */
export type Hints = {
  amount: number | null;
  direction: "in" | "out" | null;
  counterparty: string | null;
  occurredAt: string | null;
  /** Details only the provider would give. */
  hasReference: boolean;
  hasBalance: boolean;
  hasOwnAccount: boolean;
};

export function hintsOf(rawMessage: string, receivedAt: string | null): Hints {
  const message = withoutSenderNote(
    withoutSafetyNotice(rawMessage).replace(/\s+/g, " ").trim(),
  );
  const money = findMoney(message) ?? [];
  const moved = money.filter((m) => m.role === "principal" || m.role === "none")
    .map((m) => m.value);
  const amount = new Set(moved).size === 1 && Number.isInteger(moved[0]) &&
      moved[0] > 0
    ? moved[0]
    : null;
  const direction = directionOf(message) ?? plainDirection(message);
  const when = findDate(message, receivedAt);
  return {
    amount,
    direction,
    counterparty: direction ? findCounterparty(message, direction).name : null,
    occurredAt: when && when !== "unclear" ? when.at : null,
    hasReference: findReference(message).any !== null,
    hasBalance: money.some((m) => m.role === "balance"),
    hasOwnAccount: ownAccountDigits(message) !== null,
  };
}

// ------------------------------------------------------------------ reading

export function readByFields(
  rawMessage: string,
  owner: MessageOwner,
  receivedAt: string | null,
): Reading {
  const unread = (reason: UnreadReason): Reading => ({ ok: false, reason });
  // A receipt that prints both sides as fields says by those fields, not by a
  // verb, which way the money went (receipt.ts).
  const receipt = receiptOf(rawMessage);
  if (receipt && !receipt.direction) return unread("unclear_direction");
  if (receipt && !receipt.completed) return unread("unclear_status");
  const full = receipt?.text ?? withoutSenderNote(
    withoutSafetyNotice(rawMessage).replace(/\u00a0/g, " ").replace(/\s+/g, " ")
      .trim(),
  );

  if (REVERSAL.test(full)) return unread("reversal");
  const message = full.replace(DESCRIPTION, "|");

  // Every amount must be explained. When the person paid, an amount cut out with
  // the note may be a fee. When they received, a stranger wrote the note.
  if (
    !INCOMING.test(message) &&
    (rawMessage.match(ANY_AMOUNT) ?? []).length >
      (message.match(ANY_AMOUNT) ?? []).length
  ) return unread("unclear_amount");
  if (QUOTED_AMOUNT.test(message)) return unread("not_a_transaction");
  // "5,000 to NAME and 150 charges": the figure before is a total, or the
  // charge has no currency. Either way the split is not certain.
  if (UNPLACED_FEE.test(message)) return unread("unclear_amount");

  if (NOT_A_TRANSACTION.test(message)) return unread("not_a_transaction");
  if (UNFINISHED.test(message) || ARRANGED.test(message)) {
    return unread("unfinished");
  }
  if (owner.provider === "bank_sms" && unknownKinyarwanda(message)) {
    return unread("unclear_status");
  }
  const failed = FAILED.test(message);
  if (OUTCOME_UNKNOWN.test(message) || contradictsItself(message)) {
    return unread("unclear_status");
  }
  if (failed && /(?<!un|not )\bsuccessful(?:ly)?\b/i.test(message)) {
    return unread("unclear_status");
  }

  const money = findMoney(message);
  if (!money) return unread("unclear_amount");
  if (money.some((m) => m.role === "unclear")) return unread("unclear_amount");
  // An amount with no label is the one that moved only if nothing else claims to be.
  const labelled = money.filter((m) => m.role === "principal");
  const plain = money.filter((m) => m.role === "none");
  let moved = [...labelled, ...plain];
  // "Maintenance fee of RWF 1,180 has been charged": the fee IS the payment.
  const onlyFees = money.filter((m) => m.role === "fee");
  // Not in a receipt: there the amount has its own field, perhaps in dollars.
  const feeOnly = !receipt && moved.length === 0 && onlyFees.length === 1;
  if (feeOnly) moved = onlyFees;
  if (moved.length === 0) return unread("no_amount");
  if (moved.some((m) => m.value !== moved[0].value)) {
    return unread("several_amounts");
  }
  const principal = moved[0].value;
  if (!Number.isInteger(principal) || principal <= 0) {
    return unread("unclear_amount");
  }

  // Finished when it says so, or when the provider already gives the balance the
  // movement left. Any sign of trouble that is not a plain failure stops us.
  const hasBalance = money.some((m) => m.role === "balance");
  if (
    !failed && (inDoubt(message) || (!DONE.test(message) && !hasBalance))
  ) {
    return unread("unclear_status");
  }

  // Words for both directions about the person's own money: never choose.
  const receives = RECEIVED_WORD.test(message);
  const pays = PAID_WORD.test(message);
  if (!failed && receives && pays) return unread("unclear_direction");

  // Only an attempt to send or pay is ever reported as failed.
  const said = directionOf(message);
  if (receipt && said && said !== receipt.direction) {
    return unread("unclear_direction");
  }
  const direction = receipt?.direction ?? said ??
    (failed
      ? "out"
      : (hasBalance ? plainDirection(message) : null) ?? accountSide(message));
  if (!direction) return unread("unclear_direction");
  if (!failed && (direction === "in" ? pays : receives)) {
    return unread("unclear_direction");
  }

  if (feeOnly && direction === "in") return unread("unclear_amount");
  const fees = feeOnly ? [] : onlyFees.map((m) => m.value);
  const fee = failed ? 0 : fees.reduce((a, b) => a + b, 0);
  if (!Number.isInteger(fee)) return unread("unclear_amount");
  if (fee > principal) return unread("unclear_amount");
  if (direction === "in" && fee > 0) return unread("unclear_amount");

  const held = money.filter((m) => m.role === "balance");
  // "Book bal ... Avail bal ...": what can be spent is the balance people know.
  const available = held.filter((m) =>
    /\b(?:avail(?:able)?|disponible)\b[^.;]*$/i.test(message.slice(0, m.start))
  );
  const balances = (available.length === 1 ? available : held).map((m) =>
    Math.round(m.value)
  );
  if (new Set(balances).size > 1) return unread("unclear_amount");
  const balance = balances[0] ?? null;
  if (
    !failed && direction === "in" && balance !== null && balance < principal
  ) {
    return unread("unclear_amount");
  }

  const when = findDate(message, receivedAt);
  if (when === "unclear" || when === null) return unread("unclear_date");

  // Anyone can type "You have received 50,000 RWF" and send it. Money in is
  // believed only with two details a stranger would not have: the provider's
  // reference, the balance, the person's own account. Money out needs one.
  const reference = findReference(message);
  const proof = [reference.any, balance].filter((d) => d !== null).length;
  const corroborated = direction === "in"
    ? proof + (ownAccountDigits(rawMessage) !== null ? 1 : 0) >= 2
    : proof + (ownEnding(rawMessage, "out") !== null ? 1 : 0) >= 1;
  if (!corroborated) return unread("too_little_evidence");

  const party = receipt
    ? { ...receipt.party, reference: receipt.other }
    : findCounterparty(full, direction);
  const shown = accountsShown(rawMessage, direction);
  if (party.reference === null || party.reference === shown.own) {
    party.reference = shown.other;
  }
  const type = receipt?.shop
    ? "merchant_payment"
    : typeOf(full, direction, party.institution !== null);
  return {
    ok: true,
    transaction: {
      external_transaction_id: reference.unique,
      transaction_type: type,
      direction,
      status: failed ? "failed" : "success",
      amount_rwf: principal,
      fee_rwf: fee,
      balance_after_rwf: balance,
      counterparty_name: party.name ?? (type === "airtime" ? "Airtime" : null),
      counterparty_reference: party.reference,
      occurred_at: when.at,
      metadata: {
        parser_pattern: "adaptive",
        reader: ADAPTIVE_READER_VERSION,
        occurred_at_from: when.from,
        ...(owner.institution
          ? { provider_institution: owner.institution }
          : {}),
        ...(party.institution ? { institution: party.institution } : {}),
        // Which way the reader knew whose message it is, for later review.
        ...(owner.unsigned ? { provider_unsigned: true } : {}),
        ...(!reference.unique && reference.any
          ? { provider_reference: reference.any }
          : {}),
      },
    },
  };
}

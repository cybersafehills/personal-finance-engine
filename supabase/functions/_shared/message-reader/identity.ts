// Whose message is this? The first boundary of the message reader.
//
// We receive only the text of a message, never a sender we can trust, and one
// provider's message often NAMES another ("... to NAME at Airtel", "Message
// from sender: ... Bank"). So a brand name on its own proves nothing. A brand
// counts only when the message speaks AS that provider: in its heading, about
// "your <brand> account", or in its closing signature.
//
// `owner` is null when nobody, or more than one provider, speaks. The caller
// must then not guess.
//
// Pure, no I/O. Ported to Kotlin (ProviderMatchers.kt); the shared cases in
// ../tests/provider-cases.json run against both.

export type MessageProvider = "mtn_momo" | "airtel_money" | "bank_sms";

export type MessageOwner = {
  provider: MessageProvider;
  /** The bank, for bank_sms (a key of BANKS). Null: a bank, but it does not say which. */
  institution: string | null;
};

/**
 * Banks and savings institutions in Rwanda. The pattern is the name as they
 * write it about themselves; short names that are also ordinary words are
 * accepted only together with "Bank".
 */
export const BANKS: ReadonlyArray<readonly [string, string]> = [
  ["bank_of_kigali", "bank of kigali|bk ?e-?bank(?:ing)?|bk"],
  ["bank_of_africa", "bank of africa|boa(?: bank)?"],
  ["equity", "equity(?: bank)?|eazzy ?app|eazzy ?banking"],
  ["im_bank", "i ?& ?m(?: bank)?|i and m bank"],
  ["bpr", "bpr(?: bank)?"],
  ["kcb", "kcb(?: bank)?"],
  ["cogebanque", "cogebanque"],
  ["ecobank", "ecobank"],
  ["access_bank", "access ?bank"],
  ["gt_bank", "gt ?bank|guaranty trust bank"],
  ["ncba", "ncba(?: bank)?"],
  ["urwego", "urwego(?: bank)?"],
  ["unguka", "unguka(?: bank)?"],
  ["zigama", "zigama(?: css)?"],
  ["umwalimu", "umwalimu sacco"],
  ["ab_bank", "ab bank"],
  ["duterimbere", "duterimbere(?: imf)?"],
];

const AIRTEL = "airtel ?money|airtel rwanda|airtel";
const MTN =
  "mtn ?(?:momo|mobile ?money|rwanda)|momo by mtn|momo ?rwanda|mtn|momo";

/** Forms only MTN's own system writes. */
const MTN_FORMS: readonly RegExp[] = [
  /\by['’]ello\b/i,
  /\*(?:RW|EN)#\s*$/i,
  /^\s*\*1\d\d\*/,
  /\b(?:FT|ET)\s?Id\s*:/i,
  /\bFinancial Transaction Id\s*:/i,
  /\bon your mobile money account\b/i,
];

const NOTE_START =
  /\b(?:message from (?:the )?(?:sender|receiver|recipient)|sender['’]?s? message|(?<!with )message|reason|narration|remarks?|motif|raison|impamvu|ubutumwa|note)\s*:/i;
const CLOSING =
  /\b(?:(?:airtel ?money|momo|wallet|account)\s+)?(?:your new balance|new balance|balance|bal|nouveau solde|solde|asigaye(?:ho)?|usigaranye)\b\s*(?:available|disponible|actuel)?\s*(?:is|:|\.|-)*\s*(?:(?:RWF|FRW|RF)\s*)?\d/gi;

export const INCOMING =
  /\b(?:received|credited|sent you|re[çc]u|cr[ée]dit[ée]|wakiriye|yakiriye)/i;
const FEE_BEFORE_CLOSING =
  /\b(?:fees?|frais|charges?)\b\s*:?\s*(?:(?:RWF|FRW|RF)\s?)?\d[\d,.]*(?:\s?(?:RWF|FRW|RF)\b)?[\s.,;|]*$/i;

/**
 * Removes the part another PERSON wrote. Whatever stands in it (a bank's name,
 * an amount, a made-up balance) says nothing about the transaction.
 *
 * If the provider already gave the balance before the note, everything after
 * the note's label goes. Otherwise the provider's closing part starts at the
 * LAST balance in the message, which it adds after the note.
 */
export function withoutSenderNote(message: string): string {
  const start = message.match(NOTE_START);
  if (!start || start.index === undefined) return message;
  const before = message.slice(0, start.index);
  if (new RegExp(CLOSING.source, "i").test(before)) return before.trim();
  const rest = message.slice(start.index + start[0].length);
  let last = -1;
  for (const m of rest.matchAll(CLOSING)) last = m.index;
  // "Motif: ... Frais: 250 RWF. Solde: ...": a fee written right before the
  // balance is the provider's, unless a stranger sent the money and the note.
  const fee = last < 0 || INCOMING.test(before)
    ? null
    : rest.slice(0, last).match(FEE_BEFORE_CLOSING);
  if (fee?.index !== undefined) last = fee.index;
  return (last < 0 ? before : `${before}. ${rest.slice(last)}`).trim();
}

/** Does the message open with this brand as its heading? The strongest sign. */
function headedBy(message: string, brand: string): boolean {
  const name =
    `(?:${brand})(?: (?:rwanda|mobile|app|plc|ltd|css|imf|sacco|international))*`;
  return [
    // "Airtel Money: ...", "[BK] ...", "KCB Bank Rwanda. ..."
    `^\\W*(?:from\\s+)?${name}\\s*(?:[:.|\\]>!-]|(?:debit |credit |txn |transaction |e-?)?alerte?\\b|notification\\b)`,
    // "Dear customer, Equity Bank: ..."
    `^\\W*(?:dear|hello|hi|cher|chere|bonjour|muraho|mukiriya)[^.:!?]{0,40}[,:]\\s*${name}\\s*[:.!-]`,
    // "Airtel Money balance: RWF 500": nobody else reports that balance.
    `\\b${name}\\s+(?:new\\s+)?(?:balance|bal|solde)\\s*(?:is|:)?\\s*(?:(?:RWF|FRW|RF)\\s?)?\\d`,
  ].some((p) => new RegExp(p, "i").test(message));
}

/** Does the message speak AS this brand elsewhere (not merely mention it)? */
function speaksAs(message: string, brand: string): boolean {
  const name = `(?:${brand})(?: (?:rwanda|mobile|plc|ltd))*`;
  const event =
    "(?:account|wallet|a/?c|card|compte|carte|balance|solde|transfer|transaction|withdrawal|payment|purchase|recharge|deposit)";
  return [
    // "Airtel Money transaction 123 successful"
    `^\\W*${name}\\s+${event}\\b`,
    // "Dear Customer, KCB account 44XXX9052 has been debited"
    `^\\W*dear [a-z ]{2,30}, ${name}\\s+(?:account|a/?c)\\s+[\\dx*]{4,}`,
    // your own account there
    `\\b(?:your|votre|vos|yawe)\\s+${name}\\s+(?:[a-z-]+\\s+)?${event}\\b`,
    `\\b(?:your|votre)\\s+(?:account|wallet|a/?c|card|compte|carte)\\s+(?:(?:number|no\\.?|ending|ending in)\\s*)?(?:[\\dx*.-]+\\s+)?(?:at|with|in|chez|a|à)\\s+${name}\\b`,
    `\\bvotre\\s+compte\\s+${name}\\b`,
    `\\b(?:konti|compte)\\s+(?:yawe\\s+)?(?:ya|yo muri|muri|chez)\\s+${name}\\b`,
    // its own wording
    `\\b${name}\\s+(?:new\\s+)?(?:balance|bal|solde|transaction id|txn(?: id)?|receipt)\\b`,
    `\\b(?:balance|solde)\\s+${name}\\s*:`,
    `\\b(?:thank you for|merci (?:de|d'|pour)|murakoze)\\s+(?:using|banking with|choosing|utiliser|choisir|gukoresha|votre confiance)?\\s*${name}\\b`,
    // standing alone as a sentence, or signing the end (a date may follow)
    `[.!|]\\s*${name}\\s*[.!|]`,
    `(?:[.!|]|\\s[-–]|:\\d\\d(?: ?[ap]m)?)\\s*(?:regards,?\\s*|by\\s+)?${name}\\s*[.!]?\\s*(?:\\d[\\d/.:\\sTapm-]*)?$`,
  ].some((p) => new RegExp(p, "i").test(message));
}

/** "You paid / bought ... using Airtel Money": the wallet that paid. */
function paidWith(message: string, brand: string): boolean {
  return !/\b(?:account|a\/c|acct|acc|card)\b/i.test(message) &&
    new RegExp(
      `\\byou(?:'ve| have)? (?:successfully )?(?:paid|bought|purchased)\\b[^.]{0,120}\\b(?:via|using|with)\\s+(?:${brand})\\b`,
      "i",
    ).test(message);
}

/** A debit or credit of your own account "at BPR Bank" also speaks as that bank. */
function accountMovementAt(message: string, brand: string): boolean {
  return /\byour (?:account|a\/?c|card)\b[^.]{0,40}\b(?:has been |was |is )?(?:debited|credited)\b/i
    .test(message) &&
    new RegExp(`\\bat (?:${brand})\\s*[.,]`, "i").test(message);
}

/**
 * Many bank messages never name the bank: only the sender's name on the phone
 * does, and we do not receive that. Two things in the text still say "a bank":
 * a core-banking reference (FT + year + day of the year + letters or digits),
 * or a movement of an account shown by its own, partly hidden, number.
 * Bank of Kigali's eBank writes its references as FTCM...
 */
const BK_REFERENCE = /\bFTCM\d{5}[A-Z0-9]{4,}\b/;
const BANK_REFERENCE = /\bFT\d{5}[A-Z0-9]{4,}\b/;
const PHONE_NUMBER = "(?:\\+?250|0)?7[2389]";
const OWN_ACCOUNT_MOVED = new RegExp(
  `\\b(?:your|votre) (?:account|a/?c|acct|compte)\\b[^.\\d*xX]{0,20}(?!${PHONE_NUMBER})\\d*[*xX]{2,}\\d{2,}\\b[^.]{0,30}\\b(?:debited|credited|d[ée]bit[ée]|cr[ée]dit[ée])`,
  "i",
);

function unnamedBank(message: string): MessageOwner | null {
  if (BK_REFERENCE.test(message)) {
    return { provider: "bank_sms", institution: "bank_of_kigali" };
  }
  return BANK_REFERENCE.test(message) || OWN_ACCOUNT_MOVED.test(message)
    ? { provider: "bank_sms", institution: null }
    : null;
}

/** Case matters: "I sent", not the I of "I&M". */
export const FIRST_PERSON =
  /(?:^|\s)(?:I(?:['’](?:m|ve|ll|d))?|[Mm]y|[Ww]e must|[Tt]hey)\s+[A-Za-z]/;

export function identifyOwner(rawMessage: string): MessageOwner | null {
  const message = withoutSenderNote(rawMessage.replace(/\s+/g, " ").trim());
  // Written by a person about their own money, whatever it names.
  if (
    FIRST_PERSON.test(message) && !MTN_FORMS.some((r) => r.test(message))
  ) return null;
  const mtn: MessageOwner = { provider: "mtn_momo", institution: null };
  const airtel: MessageOwner = { provider: "airtel_money", institution: null };

  // A heading, or a form only MTN writes, decides alone: what follows may then
  // speak of "your Equity account" as the place the money went.
  const first: MessageOwner[] = [];
  if (MTN_FORMS.some((r) => r.test(message)) || headedBy(message, MTN)) {
    first.push(mtn);
  }
  if (headedBy(message, AIRTEL)) first.push(airtel);
  for (const [key, brand] of BANKS) {
    if (headedBy(message, brand)) {
      first.push({ provider: "bank_sms", institution: key });
    }
  }
  if (first.length > 0) return first.length === 1 ? first[0] : null;

  // No heading. If a second provider is named at all, it is not certain whose
  // words these are.
  const named = [MTN, AIRTEL, ...BANKS.map(([, brand]) => brand)].filter((b) =>
    new RegExp(`(?<![a-z0-9])(?:${b})(?![a-z0-9])`, "i").test(message)
  );
  if (named.length > 1) return null;
  if (named.length === 0) return unnamedBank(message);

  const second: MessageOwner[] = [];
  if (speaksAs(message, MTN) || paidWith(message, MTN)) second.push(mtn);
  if (speaksAs(message, AIRTEL) || paidWith(message, AIRTEL)) {
    second.push(airtel);
  }
  for (const [key, brand] of BANKS) {
    if (speaksAs(message, brand) || accountMovementAt(message, brand)) {
      second.push({ provider: "bank_sms", institution: key });
    }
  }
  return second.length === 1 ? second[0] : null;
}

/**
 * Is this Airtel or bank message worth keeping? Only one that reports money
 * moving. Codes, offers, loan notices and reminders are turned away without
 * being stored.
 */
const HAS_AMOUNT = /(?:\b(?:RWF|FRW|RF)\s?[:.]?\s?\d|\d\s?(?:RWF|FRW|RF)\b)/i;
const REPORTS_MOVEMENT =
  /\b(?:sent|paid|payment|purchased?|bought|received|transferred|transfer|debit|credit|withdrawn|withdrew|withdrawal|deposit|charged|envoy|pay|retir|re[çc]u|transf[ée]r|d[ée]bit|cr[ée]dit|yakiriye|wohereje|wakiriye|wishyuye|wabikuje|wabikije)/i;
const NEVER_KEPT =
  /\b(?:otp|one[- ]time|verification code|code is|do not share|promo|promotion|win|winner|congratulations|jackpot|loan|inguzanyo|overdue|eligible|statement is ready)\b/i;

export function reportsMoneyMoving(rawMessage: string): boolean {
  const message = withoutSenderNote(rawMessage.replace(/\s+/g, " ").trim());
  return HAS_AMOUNT.test(message) && REPORTS_MOVEMENT.test(message) &&
    !NEVER_KEPT.test(message);
}

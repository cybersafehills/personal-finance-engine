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
  /**
   * Read from HOW it is written, not from a name or a bank's own reference: an
   * institution, most likely a bank. Enough to read it, never enough on its own
   * to choose a wallet.
   */
  unsigned?: true;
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
    `(?:${brand})(?: (?:rwanda|mobile|app|plc|ltd|css|imf|sacco|international))*(?: ?\\(rwanda\\))?`;
  return [
    // "Airtel Money: ...", "[BK] ...", "KCB Bank Rwanda. ..."
    `^\\W*(?:from\\s+)?${name}\\s*(?:[:.|\\]>!-]|(?:debit |credit |txn |transaction |e-?)?alerte?\\b|notification\\b|notice\\b)`,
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
/**
 * Forms only Bank of Kigali writes: how it closes its messages, and its eBank
 * receipt with that reference. They name the other side too ("TRANSFER - MTN
 * mobile money"), so they decide before the names are counted.
 */
const BK_FORMS: readonly RegExp[] = [
  /\bfor (?:enquiry|enquiries|inquiry|inquiries),? call BK\b/i,
  /\b(?:credited|debited) (?:account|a\/c)\s*:.{0,200}\bEvent ?#\s*:\s*FTCM\d{5}/i,
];
const OWN_ACCOUNT_MOVED = new RegExp(
  `\\b(?:your|votre) (?:account|a/?c|acct|compte)\\b[^.\\d*xX]{0,20}(?!${PHONE_NUMBER})\\d*[*xX]{2,}\\d{2,}\\b[^.]{0,30}\\b(?:debited|credited|d[ée]bit[ée]|cr[ée]dit[ée])`,
  "i",
);

/**
 * The general case, for any institution and any wording. A person who writes
 * about a payment does not also print its reference, the balance it left, the
 * charge, the minute it happened and a partly hidden number. An institution
 * prints several of them, whatever words it puts between.
 */
const PRINTED_REFERENCE =
  /\b(?:ref(?:erence|[ée]rence)?|r[ée]f|txn|trans(?:action)?|trx|receipt|re[çc]u|tid|trace|nimero|numero)\b\.?\s*(?:id|no|num(?:ber|[ée]ro)?|ref(?:erence)?|y['’]\w+)?\s*[.:#-]*\s*(?=[A-Z0-9/-]*\d[A-Z0-9/-]*\d)[A-Z0-9][A-Z0-9/-]{5,}/i;
const PRINTED_BALANCE =
  /\b(?:balance|bal|solde|avail(?:able)?|asigaye(?:ho)?|hasigaye(?:ho)?|usigaranye|disponible)\b\.?[^\d.;]{0,30}\d/i;
// "Fee 0" costs a stranger nothing to type.
const PRINTED_CHARGE =
  /\b(?:charges?|chgs?|fees?|frais|commission|ikiguzi)\b[^\d.;]{0,20}[1-9]/i;
const PRINTED_MINUTE =
  /\b\d{1,4}[-/. ](?:\d{1,2}|[a-zéû]{3,9})[-/. ]\d{2,4}\b.{0,8}?\b\d{1,2}:\d{2}/i;
const HIDDEN_NUMBER =
  /(?:\d|\b|(?<=\s))[*xX]{2,}\d{2,}|\b(?:ending|irangira|(?:se )?terminant|finissant)\s+(?:in |with |by |na |par )?\d{3,}/i;
/** Your own account or card, by its partly hidden number: only its bank says that. */
const ENDING =
  "(?:ending|irangira|(?:se )?terminant|finissant)\\s+(?:in |with |by |na |par )?\\d{3,}";
const HIDDEN =
  `(?!${PHONE_NUMBER})(?:\\d+-?)?(?:[*xX]{2,}|\\*|\\.{2,3})[ -]?\\d{2,}`;
const OWN_NUMBER_SHOWN = new RegExp(
  `(?<!\\p{L})(?:(?:your|votre)\\s+(?:[\\p{L}-]+\\s+){0,2}(?:account|a/?c|acct|card|compte|carte)|konti yawe|ikarita yawe)(?!\\p{L})\\s*(?:no\\.?|number)?\\s*(?:${HIDDEN}|${ENDING})`,
  "iu",
);
/** The wordings providers.ts gives to MTN when no brand is named. */
const MTN_WORDING =
  /mobile\s?money|\bTxId:|\bdial\s+\*\d|\b(?:payment of|you have received|a transaction of|transaction with amount)\s+[\d,]+\s+RWF|[\d,]+\s+RWF\s+transferred to\b/i;

/** An account or card shown by its partly hidden number, whoever's it is. */
const LABELLED_NUMBER = new RegExp(
  `(?<!\\p{L})(?:account|acct?|a/c|card|compte|carte|konti)(?!\\p{L})(?:\\s+n[°o]?\\.)?[^\\d*xX.;]{0,20}(?:${HIDDEN}|${ENDING})`,
  "iu",
);

function writtenByInstitution(message: string): boolean {
  if (MTN_WORDING.test(message)) return false;
  const balance = PRINTED_BALANCE.test(message);
  const others = [PRINTED_CHARGE, PRINTED_MINUTE, HIDDEN_NUMBER]
    .filter((r) => r.test(message)).length;
  // Money in, typed by a stranger, is the fraud to fear: it must show a balance.
  if (INCOMING.test(message) && !balance) return false;
  if (OWN_NUMBER_SHOWN.test(message)) return true;
  if (LABELLED_NUMBER.test(message) && (balance || others >= 2)) return true;
  return PRINTED_REFERENCE.test(message)
    ? others + (balance ? 1 : 0) >= 2
    : balance && others >= 2;
}

function unnamedBank(message: string): MessageOwner | null {
  if (BK_REFERENCE.test(message)) {
    return { provider: "bank_sms", institution: "bank_of_kigali" };
  }
  if (BANK_REFERENCE.test(message) || OWN_ACCOUNT_MOVED.test(message)) {
    return { provider: "bank_sms", institution: null };
  }
  return writtenByInstitution(message)
    ? { provider: "bank_sms", institution: null, unsigned: true }
    : null;
}

/** Case matters: "I sent", not the I of "I&M". */
export const FIRST_PERSON =
  /(?:^|\s)(?:I(?:['’](?:m|ve|ll|d))?|[Mm]y|[Ww]e must|[Tt]hey)\s+[A-Za-z]/;

/**
 * `sender` is the provider the phone names as the sender, when it is one we
 * know (sender.ts). It settles what the text leaves open. A text that opens as
 * somebody else contradicts it, and then nobody is certain.
 */
export function identifyOwner(
  rawMessage: string,
  sender: MessageOwner | null = null,
): MessageOwner | null {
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
    if (
      headedBy(message, brand) ||
      (key === "bank_of_kigali" && BK_FORMS.some((r) => r.test(message)))
    ) {
      first.push({ provider: "bank_sms", institution: key });
    }
  }
  if (sender) {
    const agrees = (o: MessageOwner) =>
      o.provider === sender.provider && o.institution === sender.institution;
    return first.length === 0 || first.some(agrees) ? sender : null;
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
  // The one that is named only stands at the other end ("Sender JANE DOE,
  // Cogebanque a/c ..."). Who is writing can still show, without a name.
  // Not when it is MTN or Airtel: those messages are often the wallet's own.
  if (second.length === 0 && named[0] !== MTN && named[0] !== AIRTEL) {
    return unnamedBank(message);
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
  /\b(?:sent|paid|payment|purchased?|bought|received|transferred|transfer|debit|credit|withdrawn|withdrew|withdrawal|deposit|charged|envoy|pay|retir|re[çc]u|transf[ée]r|d[ée]bit|cr[ée]dit|yakiriye|wohereje|wakiriye|wishyuye|wabikuje|wabikije|spent|executed|recovered|deducted|wdl|moved|retrait|pr[ée]l[èe]vement|virement|chq|cash|interest|inward|money in|paiement|vers[ée]|yashyizwe|washyizwe|ashyizwe|yakuwe|yoherejwe|yabikijwe|havuyeho|hashyizweho|mwakiriye|mwohereje|mwishyuye|mwabikuje|mubikuje|mwabikije|withdr[ae]wn?|yishyuwe|[cd]r by)/i;
const NEVER_KEPT =
  /\b(?:otp|one[- ]time|verification code|code is|do not share|promo|promotion|win|winner|congratulations|jackpot|loan|inguzanyo|overdue|eligible|statement is ready)\b/i;

export function reportsMoneyMoving(rawMessage: string): boolean {
  const message = withoutSenderNote(rawMessage.replace(/\s+/g, " ").trim());
  return HAS_AMOUNT.test(message) && REPORTS_MOVEMENT.test(message) &&
    !NEVER_KEPT.test(message);
}

// A receipt printed as fields, with both sides of the payment:
//
//   TRANSFER - ... Credited account: N Debited account: N Amount: RWF N
//   Transaction Charge: RWF N Event #: ID Status: COMPLETED Date: ...
//
// Banks' internet and mobile banking write this way. It has no verb: "credited"
// and "debited" are both there, as names of fields, so the sentence rules in
// fields.ts cannot tell which way the money went. The fields can.
//
// Pure, no I/O.

export type Receipt = {
  /** The same text with its fields kept apart, and without the two sides. */
  text: string;
  /** Null when the receipt could be either side's: then nobody may guess. */
  direction: "in" | "out" | null;
  completed: boolean;
  /** The person's own account, and the other side's number. */
  own: string | null;
  other: string | null;
  party: { name: string | null; institution: string | null };
  /** Paid to a shop through the bank's own payment service. */
  shop: boolean;
};

const SIDE =
  /\b(credited|debited)\s+(?:account|a\/c)\s*(?:no\.?)?\s*:\s*(\+?[\d*xX]{4,})/gi;
const FIELD =
  /\s*(?=(?:Transaction Charge|Amount|Event ?#|Status|Date|Channel|Available Balance|Beneficiary|Sender)\s*:|Sender\s|For (?:enquir|inquir)(?:y|ies),? call\b)/g;
const PHONE = /^(?:\+?250|0)?7[2389]\d{7}$/;

export function receiptOf(rawMessage: string): Receipt | null {
  const raw = rawMessage.replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
  const sides = [...raw.matchAll(SIDE)];
  const number = (side: string) =>
    sides.filter((m) => m[1].toLowerCase() === side).map((m) => m[2]);
  const [credited, debited] = [number("credited"), number("debited")];
  if (credited.length !== 1 || debited.length !== 1) return null;

  const text = raw.replace(SIDE, " | ").replace(FIELD, " | ")
    .replace(/(?:\s*\|\s*)+/g, " | ").trim();
  const field = (name: string) =>
    text.match(new RegExp(`\\|? ?${name}\\s*:?\\s*([^|]*)`, "i"))?.[1].trim() ||
    null;

  // A bank writes to its own customer. Money that left a phone's wallet
  // therefore reached the customer; money that left an account was theirs only
  // when the receipt also has the line for what THEY were charged.
  const fromPhone = PHONE.test(debited[0]);
  const direction = fromPhone
    ? (PHONE.test(credited[0]) ? null : "in")
    : /\bTransaction Charge\s*:/i.test(raw)
    ? "out"
    : null;

  // What the receipt is for stands first: "TRANSFER - Test Bank", "Bill payment
  // - Water".
  const title = text.split(" | ")[0];
  const about = title.match(/^[^-]*\s-\s*(.+)$/)?.[1].trim() ?? null;
  const bill = /\bbill\b/i.test(title);
  const network = /^e-?kash$/i.test(about ?? "");
  return {
    text,
    direction,
    completed: /^(?:completed|successful|success)\b/i.test(
      field("\\bStatus") ?? "",
    ),
    own: direction === null
      ? null
      : direction === "out"
      ? debited[0]
      : credited[0],
    other: direction === null
      ? null
      : direction === "out"
      ? credited[0]
      : debited[0],
    party: {
      name: field(direction === "in" ? "\\bSender" : "\\bBeneficiary") ??
        (bill ? about : null),
      institution: bill || network ? null : about,
    },
    shop: /\bpay\b/i.test(title),
  };
}

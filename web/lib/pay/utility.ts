// Which directory code an airtime or electricity payment dials. Pure.
//
// "My own number" is the primary verified number: the phone the person dials
// from, so the self code (no receiver number) applies. Any other number,
// including their own second one, uses the code that names the receiver.

/** Resolved by slug, so another directory row with a like intent can't be dialled instead. */
export const UTILITY_CODE_SLUGS = {
  buy_airtime: "mtn-airtime-self",
  buy_airtime_other: "mtn-airtime-other",
  buy_electricity: "mtn-electricity",
} as const;

export const METER_RE = /^\d{6,20}$/;

export type AirtimeRoute =
  | { ok: true; intent: "buy_airtime" | "buy_airtime_other" }
  | { ok: false; error: string };

export function airtimeRoute(args: {
  /** Normalised `2507XXXXXXXX`, or null for "this phone". */
  recipient: string | null;
  primary: string | null;
  /** The network of the SIM that pays (and is dialled on). */
  payerNetwork: "mtn" | "airtel" | null;
  recipientNetwork: "mtn" | "airtel" | null;
}): AirtimeRoute {
  if (!args.recipient) return { ok: true, intent: "buy_airtime" };
  // Checked before "my own number": the self code tops up the SIM that dials.
  if (args.payerNetwork && args.recipientNetwork && args.payerNetwork !== args.recipientNetwork) {
    return { ok: false, error: `${args.payerNetwork.toUpperCase()} airtime can only go to a ${args.payerNetwork.toUpperCase()} number.` };
  }
  return { ok: true, intent: args.recipient === args.primary ? "buy_airtime" : "buy_airtime_other" };
}

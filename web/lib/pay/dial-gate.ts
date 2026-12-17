// When one tap on "Prepare" may also open the phone's dialer. The money rule:
// a payment is dialled from here at most once, only for a brand-new draft with a
// valid code, and only when the person has had every chance to see what it is.
// PURE.

export type DialGateInput = {
  /** The browser can plausibly open a dialer (a phone). */
  canDial: boolean;
  /** The receiver or name came in the page's address, not from the person. */
  fromLink: boolean;
  /** The server returned a draft that already existed (a retry or double press). */
  existed: boolean;
  /** The server built a valid code for it. */
  codeOk: boolean;
  /** The sign-in is recent enough. */
  sessionFresh: boolean;
  /** A Save On suggestion is on show and hasn't been passed over. */
  offerPending: boolean;
  /** This press started a split plan rather than a single payment. */
  startedSplit: boolean;
};

export function mayDialNow(i: DialGateInput): boolean {
  return i.canDial && !i.fromLink && !i.existed && i.codeOk && i.sessionFresh &&
    !i.offerPending && !i.startedSplit;
}

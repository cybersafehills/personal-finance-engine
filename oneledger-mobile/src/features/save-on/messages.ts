// Save On wording. Mirrors the web (web/lib/ussd/messages.ts, pay.splits) so the two say
// the same thing: OneLedger never moves money, the person sends each part, and fees are
// estimates (the provider shows the final fee). Never presented as a way around a limit.

export const SAVE_ON = {
  name: "Save On",
  capacityTitle: "Above the eKash limit for one transfer",
  capacityBody: (capacity: string, total: string, n: number) =>
    `eKash sends up to ${capacity} at a time. ${total} can go as ${n} transfers, one after another.`,
  capacityFee: (fee: string, perPart: string) =>
    `Fees: up to ${fee} in total (${perPart} at most per transfer). Your bank or wallet sets the final charge.`,
  capacityFeeExact: (fee: string, perPart: string) =>
    `Fees: ${fee} in total (${perPart} per transfer), from your provider's published tariff. Your provider shows the final fee.`,
  limitsNote: "Your bank or wallet may have lower limits of its own. Check before you send.",
  savingTitle: "Lower fees available",
  savingBodyShort: (total: string, n: number) => `Send ${total} as ${n} parts instead of one transfer.`,
  effort: (n: number) => `You'll send and approve ${n} separate payments.`,
  youSave: "You save",
  savingBody: (total: string, savings: string, n: number) =>
    `Send ${total} as ${n} parts instead of one transfer. That saves ${savings}.`,
  compare: {
    one: "One transfer",
    parts: (n: number) => `${n} parts`,
    fees: (amount: string) => `${amount} fees`,
    keep: (amount: string) => `You keep ${amount}`,
    spoken: (one: string, n: number, parts: string, keep: string) =>
      `Fees: ${one} as one transfer, ${parts} as ${n} parts. You keep ${keep}.`,
  },
  source: "Fee source",
  partRow: (i: number, amount: string) => `Part ${i} · ${amount}`,
  accept: (n: number) => `Split into ${n} parts`,
  working: "Preparing…",
  keepOne: "Or choose Send as one transfer below.",
  howItWorks:
    "OneLedger never moves money. You send each part yourself, one at a time, and confirm each before the next.",
  ekashChoice: "Send over eKash",
  ekashHint: "eKash has a limit for one transfer. Above it, the amount is offered as parts.",
  learnMore: "How Save On works",
  sheet: {
    savingDetail: (amount: string) => `Save ${amount} in fees. Tap to see how.`,
    capacityDetail: (n: number) => `Send it as ${n} transfers. Tap to see how.`,
    sendOne: "Send as one transfer",
    back: "Back to amount",
  },
  plan: {
    title: (n: number) => `Sending in ${n} parts`,
    subtitleCapacity: "This amount is above the network's limit for one transfer.",
    subtitleSaving: "Sending in parts costs less in fees.",
    thisPayment: "This payment",
    prepareNext: (i: number) => `Prepare part ${i}`,
    waiting: (i: number) => `Confirm that part ${i} went through to continue.`,
    blocked: "The last part didn't go through. Stop here, or check with your provider.",
    complete: "Every part is prepared.",
    stopped: "This split was stopped.",
    stop: "Stop here",
    remaining: (amount: string) => `Not yet prepared: ${amount}`,
    feesNote: "Fees shown are estimates, not guarantees.",
  },
  savings: {
    title: "Saved with Save On",
    intro: "Fees you did not pay because Save On sent a payment in parts instead of one transfer.",
    none: "Nothing saved yet",
    emptyBody:
      "When you send a payment in parts with Save On and every part goes through, the fees you saved show up here.",
    plans: (n: number, transfers: number) => `${n} payment${n === 1 ? "" : "s"} in parts · ${transfers} transfers`,
    inProgress: (n: number, amount: string) => `${n} in progress: about ${amount} more once every part is sent.`,
    recentTitle: "Latest savings",
    estimate:
      "Estimates from your provider's published fees; your provider shows the final fee. A saving counts only once every part has gone through.",
    seeAll: "See all savings",
    kept: "kept in your pocket",
    unavailable: "Couldn't load your savings.",
  },
  settings: {
    title: "Save On",
    subtitle: "A cheaper way to send, when there is one.",
    intro: {
      title: "Keep more of what you send",
      body: "Some MTN to MTN amounts cost less in fees when sent in parts. Save On spots them. You decide.",
      cta: "Turn on Save On",
    },
    ready: {
      title: "Save On is on",
      body: "Enter a payment as usual. If parts would cost less, you'll see the choice under the amount.",
      cta: "Make a payment",
    },
    howTitle: "How Save On works",
    how: [
      { title: "Pay as usual", body: "If parts would cost less in fees, you see the parts and the saving." },
      { title: "You choose", body: "Split it, or send it as one transfer. Nothing happens until you tap." },
      { title: "Send each part yourself", body: "One at a time. Confirm each part before the next one opens." },
    ],
    promise: "OneLedger never moves your money. Fees shown are estimates; your provider shows the final fee.",
    kindsTitle: "Where it works",
    kinds: [
      {
        title: "MTN to MTN",
        tag: "Your choice",
        body: "Between two MTN numbers, some amounts cost less in parts. Needs a published MTN fee table and Save On turned on.",
      },
      {
        title: "Large eKash sends",
        tag: "Always shown",
        body: "To another wallet or a bank, an amount above RWF 10,000,000 has to go in parts, even with Save On off.",
      },
    ],
    example: {
      title: "An example",
      lead: "Sending 180,000 RWF between two MTN numbers",
      split: "As 150,000 + 30,000",
      totalMinor: "180000",
      singleFeeMinor: "1500",
      partsFeeMinor: "500",
      keepMinor: "1000",
      parts: 2,
    },
    enable: "Suggest cheaper sends",
    enableHint: "MTN to MTN. You still choose each time.",
    question: "How big should a saving be before Save On suggests it?",
    levels: {
      any: { name: "Every Franc", hint: "Suggest a split whenever it saves anything at all." },
      balanced: { name: "Worth It", tag: "Our pick" },
      bigger: { name: "Big Wins" },
    },
    /** The line under a level that has a minimum saving; the figure comes from the server. */
    atLeast: (amount: string, only: boolean) =>
      `${only ? "Only suggest it" : "Suggest it"} when each extra transfer saves at least ${amount}.`,
    noFigure: "Suggested only when the saving is worth the extra step.",
    saved: "Saved",
    loadFailed: "Couldn't load your Save On choice.",
  },
} as const;

export type PayInstruction =
  | { ok: true; display: string; telHref: string }
  | { ok: false; error: string };

export type PayIntent = {
  id: string;
  state: string;
  paymentType: string;
  provider: string | null;
  currency: string;
  amountMinor: number;
  recipientName: string | null;
  recipientMasked: string | null;
  /** The whole number it goes to (2507XXXXXXXX), so the payer can check who they are paying. null for a merchant payment, or from an older server. */
  recipientMsisdn: string | null;
  merchantCode: string | null;
  /** The electricity meter being bought for (null otherwise, or from an older server). */
  meterNumber: string | null;
  /** The customer number a bill is paid with (null otherwise, or from an older server). */
  billingReference: string | null;
  expiresAt: string | null;
  /** When it last changed (the hand-off time while it waits). */
  updatedAt: string;
  /** True only when the provider's own message confirmed it; a payment you confirmed yourself is not. */
  verified: boolean;
  /** The Save On plan this payment is a part of, and which part. null = an ordinary payment (or an older server). */
  splitPlanId: string | null;
  splitIndex: number | null;
  /** null = no verified USSD route for this payment: the app offers no action. */
  instruction: PayInstruction | null;
};

/** Present only on your own payment of someone's payment request. */
export type PhotoShare = {
  /** Whether the review screen may offer to share your profile photo. */
  canShare: boolean;
  /** What was recorded at hand-off (null = not yet). */
  shared: boolean | null;
  revoked: boolean;
  /** The name the requester typed; OneLedger hasn't verified it. */
  requestedBy: string;
};

export type PayConfig = { pay: boolean; assistedPay: boolean; ussdDirectory: boolean; scanToPay: boolean; trustedRecipients: boolean; paymentRequests: boolean; paySplits: boolean; appExperience: boolean; utilityPayments: boolean; servicePayments: boolean; phoneVerification: boolean };

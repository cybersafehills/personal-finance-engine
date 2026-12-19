// IremboPay for credit packs on the WEB (never inside the iOS app: App Review 3.1.1). PREPARED, NOT
// LIVE, and deliberately thin: this repository has no IremboPay merchant account, API documentation,
// sandbox credentials or webhook signature scheme, so none is assumed here. Everything refuses with
// "not configured".
//
// What is decided (OneLedger's side):
//   * A paid IremboPay invoice for a pack becomes the provider-generic PackPurchase below and goes
//     through the same grant path as Apple (credit_purchase_grant, provider 'irembo'), idempotent on
//     IremboPay's own invoice/transaction reference.
//   * The person is identified from OneLedger's own invoice record (created server-side when they
//     start checkout), never from anything the payer can edit.
//   * A webhook is trusted only after its signature is verified, before the body is parsed.
//
// TODO(irembopay), needed from IremboPay / the owner before this can be built:
//   1. Merchant account approval and API documentation: invoice creation, payment status lookup,
//      webhook payload and signature verification, sandbox vs production base URLs.
//   2. Which payment methods and currencies are offered (RWF), and RWF pack prices (owner decision).
//   3. Refund / reversal notifications and how they are reported.
//   4. Env (names are OneLedger's, values come from IremboPay): CREDIT_PURCHASES_IREMBO_ENABLED,
//      IREMBOPAY_API_BASE_URL, IREMBOPAY_SECRET_KEY, IREMBOPAY_WEBHOOK_SECRET. The exact credentials
//      may differ once the documentation is in hand.
//   5. credit_purchase_controls (provider 'irembo') on, and packs with provider 'irembo'.
import { grantPackPurchase, type CreditPurchaseStore, type GrantResult, type PackPurchase } from "../purchases.ts";

type Env = Record<string, string | undefined>;

export const IREMBO_PAY_ENV = [
  "CREDIT_PURCHASES_IREMBO_ENABLED",
  "IREMBOPAY_API_BASE_URL",
  "IREMBOPAY_SECRET_KEY",
  "IREMBOPAY_WEBHOOK_SECRET",
] as const;

export function iremboPayConfigFromEnv(env: Env): { ok: true } | { ok: false; missing: string[] } {
  const missing = IREMBO_PAY_ENV.filter((k) => (k === "CREDIT_PURCHASES_IREMBO_ENABLED" ? env[k] !== "true" : !env[k]));
  return missing.length ? { ok: false, missing } : { ok: true };
}

/**
 * TODO(irembopay): the gateway, once IremboPay's API is known. Shapes are OneLedger's, not IremboPay's.
 * No implementation exists; iremboPayGatewayFromEnv always returns null.
 */
export interface IremboPayGateway {
  /** Creates a hosted checkout for one pack, recorded against OneLedger's own invoice id. */
  createCheckout(a: { oneledgerInvoiceId: string; productId: string; userId: string }): Promise<{ checkoutUrl: string; providerRef: string }>;
  /** Verifies a webhook's signature over the raw body; null when it does not verify. */
  verifyWebhook(rawBody: string, headers: Headers): Promise<IremboPaidInvoice | null>;
}

export function iremboPayGatewayFromEnv(_env: Env): IremboPayGateway | null {
  return null;
}

/** What the gateway must produce after verification: a paid (or reversed) invoice, matched to OneLedger's record. */
export type IremboPaidInvoice = {
  /** IremboPay's reference for this payment: the idempotency key. */
  providerRef: string;
  status: "paid" | "reversed" | "pending" | "failed";
  /** From OneLedger's own invoice record, never from the payload. */
  userId: string;
  productId: string;
  test: boolean;
};

/** A verified IremboPay invoice -> the provider-generic PackPurchase. Pure. */
export function mapIremboPaidInvoice(i: IremboPaidInvoice): { ok: true; purchase: PackPurchase } | { ok: false; reason: "not_paid" | "malformed" } {
  if (!i.providerRef || !i.userId || !i.productId) return { ok: false, reason: "malformed" };
  if (i.status !== "paid" && i.status !== "reversed") return { ok: false, reason: "not_paid" };
  return {
    ok: true,
    purchase: { provider: "irembo", userId: i.userId, productId: i.productId, transactionRef: i.providerRef,
      environment: i.test ? "sandbox" : "production", revoked: i.status === "reversed" },
  };
}

export type IremboResult = GrantResult | { status: "not_configured"; missing: string[] } | { status: "not_granted"; reason: "not_paid" | "malformed" | "bad_signature" };

/** An IremboPay webhook -> the shared grant path. Refuses until configured and implemented. */
export async function processIremboPayWebhook(
  rawBody: string, headers: Headers,
  d: { env: Env; gateway?: IremboPayGateway | null; store: CreditPurchaseStore },
): Promise<IremboResult> {
  const cfg = iremboPayConfigFromEnv(d.env);
  if (!cfg.ok) return { status: "not_configured", missing: cfg.missing };
  const gateway = d.gateway === undefined ? iremboPayGatewayFromEnv(d.env) : d.gateway;
  if (!gateway) return { status: "not_configured", missing: ["irembopay_gateway (not implemented: API not confirmed)"] };
  const invoice = await gateway.verifyWebhook(rawBody, headers);
  if (!invoice) return { status: "not_granted", reason: "bad_signature" };
  const mapped = mapIremboPaidInvoice(invoice);
  if (!mapped.ok) return { status: "not_granted", reason: mapped.reason };
  return grantPackPurchase(mapped.purchase, d.store);
}

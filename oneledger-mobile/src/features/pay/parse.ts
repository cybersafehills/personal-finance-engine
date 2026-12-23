import { failureForStatus, type BearerFailure } from "@/api/bearer";

import type { PayConfig, PayInstruction, PayIntent, PhotoShare } from "./types";
import { getMessages } from "@/i18n/messages";
import { serverText } from "./server-text";

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null;
const str = (v: unknown): v is string => typeof v === "string" && v.length > 0;
const strOrNull = (v: unknown): string | null => (str(v) ? v : null);

function parseInstruction(raw: unknown): PayInstruction | null {
  if (!isRecord(raw)) return null;
  if (raw.ok === true && str(raw.display) && str(raw.telHref)) {
    // Only ever a plain tel: link; anything else is dropped, never opened.
    if (!raw.telHref.startsWith("tel:")) return null;
    return { ok: true, display: raw.display, telHref: raw.telHref };
  }
  if (raw.ok === false && str(raw.error)) return { ok: false, error: serverText(raw.error) };
  return null;
}

export function parseIntent(raw: unknown): PayIntent | null {
  if (!isRecord(raw)) return null;
  if (!str(raw.id) || !str(raw.state) || !str(raw.paymentType)) return null;
  if (typeof raw.amountMinor !== "number" || !Number.isFinite(raw.amountMinor)) return null;
  return {
    id: raw.id,
    state: raw.state,
    paymentType: raw.paymentType,
    provider: strOrNull(raw.provider),
    currency: str(raw.currency) ? raw.currency : "RWF",
    amountMinor: raw.amountMinor,
    recipientName: strOrNull(raw.recipientName),
    recipientMasked: strOrNull(raw.recipientMasked),
    recipientMsisdn: strOrNull(raw.recipientMsisdn),
    merchantCode: strOrNull(raw.merchantCode),
    meterNumber: strOrNull(raw.meterNumber),
    billingReference: strOrNull(raw.billingReference),
    expiresAt: strOrNull(raw.expiresAt),
    updatedAt: str(raw.updatedAt) ? raw.updatedAt : new Date().toISOString(),
    verified: raw.verified === true,
    splitPlanId: strOrNull(raw.splitPlanId),
    splitIndex: typeof raw.splitIndex === "number" && Number.isInteger(raw.splitIndex) ? raw.splitIndex : null,
    instruction: parseInstruction(raw.instruction),
  };
}

export type PayConfigResult =
  | ({ ok: true } & PayConfig)
  | ({ ok: false } & BearerFailure);

export function parseConfigResponse(status: number, body: unknown): PayConfigResult {
  if (status === 200 && isRecord(body) && body.ok === true && isRecord(body.config)) {
    return {
      ok: true,
      pay: body.config.pay === true,
      assistedPay: body.config.assistedPay === true,
      ussdDirectory: body.config.ussdDirectory === true,
      scanToPay: body.config.scanToPay === true,
      trustedRecipients: body.config.trustedRecipients === true,
      paymentRequests: body.config.paymentRequests === true,
      // Save On is opt-in on the server: anything but an explicit true hides it.
      paySplits: body.config.paySplits === true,
      // App Experience is dark on the server unless switched on: anything but true is off.
      appExperience: body.config.appExperience === true,
      // An older server has neither: airtime and electricity stay on the directory.
      utilityPayments: body.config.utilityPayments === true,
      servicePayments: body.config.servicePayments === true,
      phoneVerification: body.config.phoneVerification === true,
    };
  }
  const f = failureForStatus(status, "Payments");
  return { ok: false, reason: f.reason, message: getMessages().pay.failure(f.reason, f.message, "payments") };
}

function parsePhotoShare(raw: unknown): PhotoShare | null {
  if (!isRecord(raw) || !str(raw.requestedBy)) return null;
  return {
    canShare: raw.canShare === true,
    shared: typeof raw.shared === "boolean" ? raw.shared : null,
    revoked: raw.revoked === true,
    requestedBy: raw.requestedBy,
  };
}

export type PayIntentResult =
  | { ok: true; intent: PayIntent; existed: boolean; photoShare?: PhotoShare }
  | { ok: false; reason: "not_found" | "unavailable" | "unauthorized" | "mfa_required" | "error"; message: string };

/**
 * One parser for the create, read and handoff responses (all `{ ok, intent }`).
 * A 4xx with a user-safe `message` (a refused amount, a turned-off feature) is
 * passed through; anything else gets a generic line.
 */
export function parseIntentResponse(status: number, body: unknown): PayIntentResult {
  if (status === 200 && isRecord(body) && body.ok === true) {
    if (body.intent === null) {
      const gone = body.reason === "unavailable";
      return { ok: false, reason: gone ? "unavailable" : "not_found", message: gone ? getMessages().pay.parse.unavailable : getMessages().pay.parse.notFound };
    }
    const intent = parseIntent(body.intent);
    if (intent) {
      const photoShare = parsePhotoShare(body.photoShare);
      return { ok: true, intent, existed: body.existed === true, ...(photoShare ? { photoShare } : {}) };
    }
    return { ok: false, reason: "error", message: getMessages().pay.parse.notUnderstood };
  }
  if (status === 404 && isRecord(body) && body.error === "not_found") {
    return { ok: false, reason: "not_found", message: getMessages().pay.parse.notFound };
  }
  if ((status === 403 || status === 409 || status === 422) && isRecord(body) && body.ok === false && str(body.message)) {
    return { ok: false, reason: "error", message: serverText(body.message) };
  }
  const f = failureForStatus(status, "That payment");
  return { ok: false, reason: f.reason, message: getMessages().pay.failure(f.reason, f.message, "thatPayment") };
}

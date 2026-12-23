import "server-only";

import { randomUUID } from "node:crypto";
import { getServiceCodeBySlug, getServiceCodeForPayment } from "../ussd/queries";
import { type ParamSpec, redactUssdForAnalytics } from "../ussd/capability";
import { supabaseSession } from "../supabase-session-server";
import { paymentIntentTtlHours } from "./gate";
import {
  guessProvider,
  maskMsisdn,
  normalizeRwandaMsisdn,
  providerNetworkForAccount,
} from "./phone";
import { airtimeRoute, METER_RE, UTILITY_CODE_SLUGS } from "./utility";
import { findUtilityCode } from "./utility-code";

// Creating a draft payment intent, shared by the web server action
// (app/pay/assisted-actions.ts, which adds the cookie MFA step-up, the feature
// gate and revalidation) and the mobile API (app/api/mobile/pay/intents, which
// adds the bearer guard). Everything that decides what an intent contains lives
// here once: validation, the published directory service code, and the
// idempotent create_payment_intent RPC (membership-checked, deduped on
// (workspace_id, idempotency_key)). Never charges anything - the result is a
// `draft`. Callers MUST have already checked the gate and the caller's identity.

export type PayIntentResult =
  | { ok: true; id: string; existed?: boolean }
  | { ok: false; error: string };

export const PAYMENT_TYPES = [
  "pay_person",
  "pay_merchant",
  "pay_bill",
  "buy_electricity",
  "buy_airtime",
  "government",
] as const;
export type PaymentType = (typeof PAYMENT_TYPES)[number];

export function isPaymentType(v: string): v is PaymentType {
  return (PAYMENT_TYPES as readonly string[]).includes(v);
}

export type DraftInput = {
  paymentType: string;
  provider?: string;
  sourceAccountId?: string;
  amountMinor: number;
  recipientName?: string;
  recipientMsisdn?: string;
  merchantCode?: string;
  meterNumber?: string;
  billingReference?: string;
  governmentReference?: string;
  /**
   * Paying a utility from a saved ID number: what is paid, which company, and
   * the code the person was shown. The code must still be the one that fits.
   */
  utilityService?: { service: string; provider: string; codeId: string };
  serviceCodeId?: string;
  ussdTemplate?: string;
  ussdParamSpecs?: ParamSpec[];
  note?: string;
  category?: string;
  budgetId?: string;
  trustedRecipientId?: string;
  templateId?: string;
  /** Client-held key so a retried submit is a no-op, not a duplicate. */
  idempotencyKey?: string;
};

function recipientKindFor(type: string): string | null {
  switch (type) {
    case "pay_person":
    case "buy_airtime":
      return "phone";
    case "pay_merchant":
      return "merchant";
    case "pay_bill":
      return "biller";
    case "buy_electricity":
      return "meter";
    default:
      return "other";
  }
}

function toParamSpecs(
  parameters: readonly {
    key: string;
    kind: ParamSpec["kind"];
    required: boolean;
    format_regex: string | null;
    min_length: number | null;
    max_length: number | null;
  }[],
): ParamSpec[] {
  return parameters.map((p) => ({
    key: p.key,
    kind: p.kind,
    required: p.required,
    formatRegex: p.format_regex,
    minLength: p.min_length,
    maxLength: p.max_length,
  }));
}

/** The paying account's Space and network, or null if unknown / not readable. */
async function payingAccount(
  supabase: Awaited<ReturnType<typeof supabaseSession>>,
  accountId: string | undefined,
): Promise<{ workspace_id: string; provider: string | null } | null> {
  if (!accountId) return null;
  const { data } = await supabase
    .from("accounts")
    .select("workspace_id, provider")
    .eq("id", accountId)
    .maybeSingle();
  return (data as { workspace_id: string; provider: string | null } | null) ?? null;
}

export async function createPaymentIntent(args: {
  supabase: Awaited<ReturnType<typeof supabaseSession>>;
  workspaceId: string | null;
  input: DraftInput;
  /** Advisory "recent sign-in" signal recorded on the intent. */
  sessionFresh: boolean;
  /**
   * The paying account's `provider` (e.g. `mtn_momo`), read server-side. A
   * merchant / bill payment has no recipient number to guess a network from, so
   * the account's own network (the SIM the USSD is dialled on) is the fallback,
   * exactly as the web form does in the browser.
   */
  accountProvider?: string | null;
  /**
   * Paying someone's payment request: the digest of its token. The database
   * then takes the amount and recipient from the request itself and remembers
   * who prepared it (create_payment_request_intent).
   */
  paymentRequestTokenHash?: string;
}): Promise<PayIntentResult> {
  const { supabase, workspaceId, input, sessionFresh, accountProvider } = args;
  if (!isPaymentType(input.paymentType)) {
    return { ok: false, error: "Unknown payment type." };
  }
  if (!Number.isInteger(input.amountMinor) || input.amountMinor <= 0) {
    return { ok: false, error: "Enter an amount greater than zero." };
  }

  const norm = input.recipientMsisdn
    ? normalizeRwandaMsisdn(input.recipientMsisdn)
    : { normalized: null, display: "" };
  if (input.recipientMsisdn && !norm.normalized) {
    return {
      ok: false,
      error: "That doesn't look like a Rwandan mobile number.",
    };
  }

  const account = await payingAccount(supabase, input.sourceAccountId);
  const utility = input.paymentType === "buy_airtime" ||
    input.paymentType === "buy_electricity" || input.utilityService !== undefined;

  const meterNumber = input.meterNumber?.replace(/\s/g, "") || null;
  if (input.paymentType === "buy_electricity" && !(meterNumber && METER_RE.test(meterNumber))) {
    return { ok: false, error: "Enter your meter number (6 to 20 digits)." };
  }

  // Airtime, electricity and other utilities are dialled on the paying SIM, so
  // its network decides the code - never the receiver's number.
  const providerGuess = utility
    ? providerNetworkForAccount(account?.provider ?? accountProvider) ??
      input.provider ?? "mtn"
    : input.provider ?? guessProvider(norm.normalized) ??
      providerNetworkForAccount(accountProvider) ?? null;

  // Give the intent a real USSD template to hand off with, resolved
  // from the published directory (never a hard-coded string). Only the
  // redacted template is persisted.
  // For airtime and electricity the code is always resolved afresh: a repeated
  // payment or template may carry one that no longer fits the receiver.
  let serviceCodeId = utility ? null : input.serviceCodeId ?? null;
  let ussdRedacted: string | null = utility
    ? null
    : input.ussdTemplate && input.ussdParamSpecs
    ? redactUssdForAnalytics(input.ussdTemplate, input.ussdParamSpecs)
    : (input.ussdTemplate ?? null);
  // Map the payment type onto the published directory `intent` we can
  // hand off with. Without this, a merchant / bill payment never gets a
  // service_code_id and the review screen can only ever say "no
  // verified USSD route" - the concatenated *182*8*1*code*amount# form
  // is generated from the resolved code, never hard-coded here.
  let directoryIntent: string | null = input.paymentType === "pay_person"
    ? "send_money"
    : input.paymentType === "pay_merchant"
    ? "merchant_payment"
    : input.paymentType === "buy_electricity"
    ? "buy_electricity"
    : null;
  if (input.paymentType === "buy_airtime") {
    const route = airtimeRoute({
      recipient: norm.normalized,
      primary: null,
      payerNetwork: providerNetworkForAccount(account?.provider ?? accountProvider),
      recipientNetwork: guessProvider(norm.normalized),
    });
    if (!route.ok) return { ok: false, error: route.error };
    directoryIntent = route.intent;
  }
  if (
    !input.utilityService &&
    !serviceCodeId &&
    directoryIntent &&
    (providerGuess === "mtn" || providerGuess === "airtel")
  ) {
    let code;
    if (directoryIntent === "buy_electricity") {
      code = await findUtilityCode("buy_electricity", "reg", providerGuess);
    } else if (utility) {
      // Published for MTN only.
      const found = providerGuess === "mtn"
        ? await getServiceCodeBySlug(UTILITY_CODE_SLUGS[directoryIntent as keyof typeof UTILITY_CODE_SLUGS])
        : null;
      code = found?.state === "published" &&
          !(found.effective_to && Date.parse(found.effective_to) <= Date.now())
        ? found
        : null;
    } else {
      code = await getServiceCodeForPayment(providerGuess, directoryIntent);
    }
    if (code) {
      serviceCodeId = code.id;
      ussdRedacted = redactUssdForAnalytics(code.ussd_template, toParamSpecs(code.parameters));
    }
  }

  if (input.utilityService) {
    const { service, provider, codeId } = input.utilityService;
    const network = providerNetworkForAccount(account?.provider ?? accountProvider);
    const code = await findUtilityCode(service, provider, network);
    if (!code || code.id !== codeId) {
      return { ok: false, error: "The code for this payment has changed. Go back and try again." };
    }
    serviceCodeId = code.id;
    ussdRedacted = redactUssdForAnalytics(code.ussd_template, toParamSpecs(code.parameters));
  }

  // The intent MUST live in the same Space as the paying account's
  // transactions: the SMS reconciler only matches an intent to a transaction
  // in the SAME workspace. Using the *active* Space instead (e.g. paying from a
  // Household Space while the MoMo account belongs to Personal) saved the intent
  // where its confirming SMS could never be matched, so it waited forever.
  const intentWorkspaceId = account?.workspace_id ?? workspaceId;

  const payload: Record<string, unknown> = {
    workspace_id: intentWorkspaceId,
    idempotency_key: input.idempotencyKey ?? randomUUID(),
    payment_type: input.paymentType,
    provider: providerGuess,
    source_account_id: input.sourceAccountId ?? null,
    amount_minor: input.amountMinor,
    recipient_kind: recipientKindFor(input.paymentType),
    recipient_name: input.recipientName ?? null,
    recipient_msisdn_normalized: norm.normalized,
    recipient_msisdn_masked: norm.normalized
      ? maskMsisdn(norm.normalized)
      : null,
    merchant_code: input.merchantCode ?? null,
    meter_number: meterNumber,
    billing_reference: input.billingReference ?? null,
    government_reference: input.governmentReference ?? null,
    service_code_id: serviceCodeId,
    ussd_string_redacted: ussdRedacted,
    note: input.note ?? null,
    category: input.category ?? null,
    budget_id: input.budgetId ?? null,
    trusted_recipient_id: input.trustedRecipientId ?? null,
    template_id: input.templateId ?? null,
    ttl_hours: paymentIntentTtlHours(),
    session_fresh: sessionFresh,
  };

  const create = (body: Record<string, unknown>) =>
    args.paymentRequestTokenHash
      ? supabase.rpc("create_payment_request_intent", {
        p_token_hash: args.paymentRequestTokenHash,
        payload: body,
      })
      : supabase.rpc("create_payment_intent", { payload: body });

  let { data, error } = await create(payload);
  if (
    error && /not_authorized/i.test(error.message) &&
    intentWorkspaceId !== workspaceId
  ) {
    // Not a member of the account's Space (e.g. a shared account): fall back
    // to the Space the user is working in rather than failing the payment.
    ({ data, error } = await create({ ...payload, workspace_id: workspaceId }));
  }
  if (error) {
    if (/not_authorized/i.test(error.message)) {
      return { ok: false, error: "You're not a member of this workspace." };
    }
    if (/invalid_amount/i.test(error.message)) {
      return { ok: false, error: "Enter a valid amount." };
    }
    if (/own_payment_request/i.test(error.message)) {
      return { ok: false, error: "That's your own payment request." };
    }
    if (/payment_request_(not_found|unavailable)/i.test(error.message)) {
      return { ok: false, error: "That payment request is no longer open." };
    }
    return { ok: false, error: "Could not prepare the payment." };
  }
  const result = data as { id: string; existed: boolean };
  return { ok: true, id: result.id, existed: result.existed };
}

"use server";

import { revalidatePath } from "next/cache";
import { supabaseSession } from "../../lib/supabase-session-server";
import { getActiveWorkspaceId } from "../../lib/queries";
import {
  assertAssistedPayEnabled,
  assertPaymentIntentSurfaceEnabled,
  FeatureDisabledError,
  isPaymentTemplatesEnabled,
  isTrustedRecipientsEnabled,
} from "../../lib/pay/gate";
import {
  guessProvider,
  maskMsisdn,
  normalizeRwandaMsisdn,
} from "../../lib/pay/phone";
import { normalizeAccountReference } from "../../lib/pay/ekash";
import { isSessionFresh } from "../../lib/pay/intents";
import { buildUssdInstruction } from "../../lib/pay/instruction";
import { buildTelHref } from "../../lib/ussd/capability";
import { getServiceCodeById } from "../../lib/ussd/queries";
import { recordPaymentHandoff } from "../../lib/pay/handoff";
import {
  createPaymentIntent,
  type DraftInput,
  isPaymentType,
  type PayIntentResult,
} from "../../lib/pay/create-intent";
import { requireMfaForSensitiveAction } from "../../lib/auth/assurance";

export type PayResult = { ok: true } | { ok: false; error: string };
export type { DraftInput, PayIntentResult };

async function ctx() {
  const supabase = await supabaseSession();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const workspaceId = await getActiveWorkspaceId();
  return { supabase, userId: user?.id ?? null, workspaceId };
}

function mapErr(err: unknown): { ok: false; error: string } {
  if (err instanceof FeatureDisabledError) {
    return {
      ok: false,
      error: "Assisted Quick Pay is turned off for your account.",
    };
  }
  return { ok: false, error: "Something went wrong." };
}

// ---------------------------------------------------------------------------
// Drafts & intents
// ---------------------------------------------------------------------------

/**
 * Create a draft payment intent via the Phase N RPC. The RPC generates
 * the idempotency key (or reuses a client-supplied one) and dedupes on
 * (workspace_id, idempotency_key), so a double-submit yields one row.
 * Never charges anything — the result is a `draft`.
 */
export async function createDraftIntent(
  input: DraftInput,
): Promise<PayIntentResult> {
  await requireMfaForSensitiveAction("/pay");
  try {
    const { supabase, userId, workspaceId } = await ctx();
    if (!userId) return { ok: false, error: "Sign in to prepare a payment." };
    assertAssistedPayEnabled(workspaceId);
    const result = await createPaymentIntent({
      supabase,
      workspaceId,
      input,
      sessionFresh: await isSessionFresh(),
    });
    if (result.ok) revalidatePath("/pay/activity");
    return result;
  } catch (err) {
    return mapErr(err);
  }
}

export type PreparedDraft =
  | {
    ok: true;
    id: string;
    /** True when this is a retry or double press that returned an older draft. */
    existed: boolean;
    sessionFresh: boolean;
    /** The dial link for this draft's code, only when one was built. */
    telHref: string | null;
  }
  | { ok: false; error: string };

/**
 * createDraftIntent plus the draft's own dial link, for the one-tap "prepare
 * and dial" on a phone. The link comes from the same builder as the review
 * page (the directory's published code), so what is dialled is what the review
 * page would have shown. Deciding whether to dial is the caller's, through
 * lib/pay/dial-gate.ts: this only reports.
 */
export async function prepareDraftForDial(
  input: DraftInput,
  /** Only a phone that may dial asks for the link; everyone else skips the extra reads. */
  wantDialLink: boolean,
): Promise<PreparedDraft> {
  const res = await createDraftIntent(input);
  if (!res.ok) return res;
  const existed = res.existed === true;
  if (!wantDialLink || existed) {
    return { ok: true, id: res.id, existed, sessionFresh: false, telHref: null };
  }
  const sessionFresh = await isSessionFresh().catch(() => false);
  let telHref: string | null = null;
  try {
    const { supabase } = await ctx();
    const { data: row } = await supabase
      .from("payment_intents")
      .select(
        "state, service_code_id, payment_type, currency, amount_minor, recipient_msisdn_normalized, merchant_code, meter_number, billing_reference, government_reference",
      )
      .eq("id", res.id)
      .maybeSingle();
    if (row?.state === "draft" && row.service_code_id) {
      const code = await getServiceCodeById(row.service_code_id);
      const filled = buildUssdInstruction(row, code);
      if (filled?.ok) telHref = buildTelHref(filled.dial);
    }
  } catch {
    // No link: the review page still has the code.
  }
  return { ok: true, id: res.id, existed, sessionFresh, telHref };
}

export async function updateDraftIntent(
  id: string,
  patch: Record<string, unknown>,
): Promise<PayResult> {
  try {
    const { supabase, workspaceId } = await ctx();
    assertAssistedPayEnabled(workspaceId);
    const { error } = await supabase.rpc("update_draft_payment_intent", {
      p_id: id,
      patch,
    });
    if (error) {
      if (/not_draft/i.test(error.message)) {
        return { ok: false, error: "This payment is no longer a draft." };
      }
      if (/not_authorized/i.test(error.message)) {
        return { ok: false, error: "You can't edit this payment." };
      }
      return { ok: false, error: "Could not save your changes." };
    }
    revalidatePath(`/pay/${id}`);
    return { ok: true };
  } catch (err) {
    return mapErr(err);
  }
}

/**
 * Record a handoff gesture and move the intent to
 * awaiting_verification. This is a *navigation* event, not a payment —
 * it never claims the payment succeeded.
 */
export async function recordHandoff(
  id: string,
  method: "dialer" | "copy" | "qr",
  outcome:
    | "dialer_opened"
    | "dialer_unsupported"
    | "copied"
    | "qr_shown"
    | "fallback_shown",
): Promise<PayResult> {
  try {
    const { supabase, workspaceId } = await ctx();
    assertPaymentIntentSurfaceEnabled(workspaceId);
    // The shared core (lib/pay/handoff.ts) does the work. Like before, the web
    // does not surface an attempt error: the panel just refreshes.
    await recordPaymentHandoff({ supabase, workspaceId, id, method, outcome });
    revalidatePath(`/pay/${id}`);
    revalidatePath("/pay/activity");
    return { ok: true };
  } catch (err) {
    return mapErr(err);
  }
}

// ---------------------------------------------------------------------------
// Phase 2b: reconciliation resolution
// ---------------------------------------------------------------------------

export async function applyReconciliation(
  reconciliationId: string,
): Promise<PayResult> {
  try {
    const { supabase, workspaceId } = await ctx();
    assertPaymentIntentSurfaceEnabled(workspaceId);
    const { error } = await supabase.rpc("apply_payment_reconciliation", {
      p_id: reconciliationId,
    });
    if (error) {
      if (/not_authorized/i.test(error.message)) {
        return { ok: false, error: "You can't apply this match." };
      }
      if (/not_linkable/i.test(error.message)) {
        return {
          ok: false,
          error: "This match can't be applied from its current state.",
        };
      }
      return { ok: false, error: "Could not apply the match." };
    }
    revalidatePath("/pay/reconciliation");
    revalidatePath("/pay/activity");
    return { ok: true };
  } catch (err) {
    return mapErr(err);
  }
}

export async function rejectReconciliation(
  reconciliationId: string,
  reason: string,
): Promise<PayResult> {
  try {
    const { supabase, workspaceId } = await ctx();
    assertPaymentIntentSurfaceEnabled(workspaceId);
    const { error } = await supabase.rpc("reject_payment_reconciliation", {
      p_id: reconciliationId,
      p_reason: reason.trim().slice(0, 500) || null,
    });
    if (error) {
      if (/not_authorized/i.test(error.message)) {
        return { ok: false, error: "You can't reject this match." };
      }
      return { ok: false, error: "Could not reject the match." };
    }
    revalidatePath("/pay/reconciliation");
    revalidatePath("/pay/activity");
    return { ok: true };
  } catch (err) {
    return mapErr(err);
  }
}

export async function linkPaymentManually(
  intentId: string,
  transactionId: string,
  reason: string,
): Promise<PayResult> {
  try {
    const { supabase, workspaceId } = await ctx();
    assertPaymentIntentSurfaceEnabled(workspaceId);
    const { error } = await supabase.rpc("link_payment_manually", {
      p_intent_id: intentId,
      p_transaction_id: transactionId,
      p_reason: reason.trim().slice(0, 500) || null,
    });
    if (error) {
      if (/not_authorized/i.test(error.message)) {
        return { ok: false, error: "You can't link this payment." };
      }
      if (/transaction_already_linked/i.test(error.message)) {
        return {
          ok: false,
          error: "That transaction is already linked to another payment.",
        };
      }
      if (/not_linkable|cross_workspace/i.test(error.message)) {
        return {
          ok: false,
          error: "This payment can't be linked to that transaction.",
        };
      }
      return { ok: false, error: "Could not link the payment." };
    }
    revalidatePath(`/pay/${intentId}`);
    revalidatePath("/pay/reconciliation");
    revalidatePath("/pay/activity");
    return { ok: true };
  } catch (err) {
    return mapErr(err);
  }
}

export async function manuallyConfirm(
  id: string,
  note: string,
): Promise<PayResult> {
  try {
    const { supabase, workspaceId } = await ctx();
    assertPaymentIntentSurfaceEnabled(workspaceId);
    const { error } = await supabase.rpc("manually_confirm_payment", {
      p_intent_id: id,
      p_note: note.trim().slice(0, 500) || null,
    });
    if (error) {
      if (/not_confirmable/i.test(error.message)) {
        return {
          ok: false,
          error: "This payment can't be confirmed from its current state.",
        };
      }
      return { ok: false, error: "Could not record your confirmation." };
    }
    revalidatePath(`/pay/${id}`);
    revalidatePath("/pay/activity");
    return { ok: true };
  } catch (err) {
    return mapErr(err);
  }
}

export async function markIntentFailed(
  id: string,
  reason: string,
): Promise<PayResult> {
  return transitionUser(id, "failed", reason);
}

export async function cancelIntent(id: string): Promise<PayResult> {
  return transitionUser(id, "cancelled", "");
}

async function transitionUser(
  id: string,
  toState: string,
  reason: string,
): Promise<PayResult> {
  try {
    const { supabase, workspaceId } = await ctx();
    assertPaymentIntentSurfaceEnabled(workspaceId);
    const { error } = await supabase.rpc("transition_payment_intent", {
      p_id: id,
      p_to_state: toState,
      p_reason: reason.trim() || null,
      p_evidence: {},
    });
    if (error) {
      if (/invalid_transition/i.test(error.message)) {
        return {
          ok: false,
          error: "That isn't allowed from this payment's current state.",
        };
      }
      return { ok: false, error: "Could not update the payment." };
    }
    revalidatePath(`/pay/${id}`);
    revalidatePath("/pay/activity");
    return { ok: true };
  } catch (err) {
    return mapErr(err);
  }
}

/**
 * "Pay again" — creates a fresh editable draft prefilled from a prior
 * intent. Never repeats the earlier payment; the user must review and
 * hand off again.
 */
export async function payAgain(
  sourceIntentId: string,
): Promise<PayIntentResult> {
  await requireMfaForSensitiveAction("/pay/activity");
  try {
    const { supabase, userId, workspaceId } = await ctx();
    if (!userId) return { ok: false, error: "Sign in first." };
    assertAssistedPayEnabled(workspaceId);

    const { data: src, error } = await supabase
      .from("payment_intents")
      .select(
        "payment_type, provider, source_account_id, amount_minor, recipient_name, recipient_msisdn_normalized, merchant_code, meter_number, billing_reference, government_reference, service_code_id, ussd_string_redacted, note, category, budget_id, trusted_recipient_id",
      )
      .eq("id", sourceIntentId)
      .maybeSingle();
    if (error || !src) {
      return { ok: false, error: "Couldn't find that payment." };
    }

    return createDraftIntent({
      paymentType: src.payment_type,
      provider: src.provider ?? undefined,
      sourceAccountId: src.source_account_id ?? undefined,
      amountMinor: src.amount_minor,
      recipientName: src.recipient_name ?? undefined,
      recipientMsisdn: src.recipient_msisdn_normalized ?? undefined,
      merchantCode: src.merchant_code ?? undefined,
      meterNumber: src.meter_number ?? undefined,
      billingReference: src.billing_reference ?? undefined,
      governmentReference: src.government_reference ?? undefined,
      serviceCodeId: src.service_code_id ?? undefined,
      ussdTemplate: src.ussd_string_redacted ?? undefined,
      note: src.note ?? undefined,
      category: src.category ?? undefined,
      budgetId: src.budget_id ?? undefined,
      trustedRecipientId: src.trusted_recipient_id ?? undefined,
    });
  } catch (err) {
    return mapErr(err);
  }
}

// ---------------------------------------------------------------------------
// Trusted recipients
// ---------------------------------------------------------------------------

export type RecipientInput = {
  displayName: string;
  kind: string;
  msisdn?: string;
  merchantCode?: string;
  accountReference?: string;
  provider?: string;
  relationship?: string;
  defaultCategory?: string;
  trustStatus?: "saved" | "trusted_by_user";
};

export async function createTrustedRecipient(
  input: RecipientInput,
): Promise<PayResult> {
  try {
    const { supabase, userId, workspaceId } = await ctx();
    if (!userId) return { ok: false, error: "Sign in first." };
    if (!isTrustedRecipientsEnabled(workspaceId)) {
      throw new FeatureDisabledError("trusted_recipients");
    }
    if (!input.displayName.trim()) {
      return { ok: false, error: "Give the recipient a name." };
    }
    const norm = input.msisdn
      ? normalizeRwandaMsisdn(input.msisdn)
      : { normalized: null, display: "" };
    if (input.msisdn && !norm.normalized) {
      return {
        ok: false,
        error: "That doesn't look like a Rwandan mobile number.",
      };
    }
    const merchantCode = input.merchantCode?.replace(/\s/g, "") || null;
    if (merchantCode && !/^\d{3,12}$/.test(merchantCode)) {
      return { ok: false, error: "Enter the merchant code: 3 to 12 digits." };
    }
    const accountReference = input.accountReference?.trim()
      ? normalizeAccountReference(input.accountReference)
      : null;
    if (input.accountReference?.trim() && !accountReference) {
      return { ok: false, error: "Enter a valid account number without * or #." };
    }
    if (!norm.normalized && !merchantCode && !accountReference) {
      return {
        ok: false,
        error: "Add a phone number, merchant code, or reference.",
      };
    }

    const { error } = await supabase.from("trusted_recipients").insert({
      workspace_id: workspaceId,
      created_by: userId,
      display_name: input.displayName.trim(),
      kind: input.kind,
      normalized_msisdn: norm.normalized,
      msisdn_display: norm.normalized ? norm.display : null,
      provider: input.provider ?? guessProvider(norm.normalized) ?? null,
      merchant_code: merchantCode,
      account_reference: accountReference,
      relationship: input.relationship?.trim() || null,
      default_category: input.defaultCategory?.trim() || null,
      trust_status: input.trustStatus === "trusted_by_user"
        ? "trusted_by_user"
        : "saved",
    });
    if (error) {
      if (/duplicate|unique/i.test(error.message)) {
        return { ok: false, error: "You've already saved this recipient." };
      }
      return { ok: false, error: "Could not save the recipient." };
    }
    revalidatePath("/pay/recipients");
    return { ok: true };
  } catch (err) {
    return mapErr(err);
  }
}

export async function updateTrustedRecipient(
  id: string,
  patch: Partial<RecipientInput>,
): Promise<PayResult> {
  try {
    const { supabase, workspaceId } = await ctx();
    if (!isTrustedRecipientsEnabled(workspaceId)) {
      throw new FeatureDisabledError("trusted_recipients");
    }
    const update: Record<string, unknown> = {};
    if (patch.displayName !== undefined) {
      update.display_name = patch.displayName.trim();
    }
    if (patch.relationship !== undefined) {
      update.relationship = patch.relationship.trim() || null;
    }
    if (patch.defaultCategory !== undefined) {
      update.default_category = patch.defaultCategory.trim() || null;
    }
    if (patch.trustStatus !== undefined) {
      update.trust_status = patch.trustStatus === "trusted_by_user"
        ? "trusted_by_user"
        : "saved";
    }
    const { error } = await supabase.from("trusted_recipients").update(update)
      .eq("id", id);
    if (error) return { ok: false, error: "Could not update the recipient." };
    revalidatePath("/pay/recipients");
    return { ok: true };
  } catch (err) {
    return mapErr(err);
  }
}

export async function deleteTrustedRecipient(id: string): Promise<PayResult> {
  try {
    const { supabase, workspaceId } = await ctx();
    if (!isTrustedRecipientsEnabled(workspaceId)) {
      throw new FeatureDisabledError("trusted_recipients");
    }
    const { error } = await supabase.from("trusted_recipients").delete().eq(
      "id",
      id,
    );
    if (error) return { ok: false, error: "Could not remove the recipient." };
    revalidatePath("/pay/recipients");
    return { ok: true };
  } catch (err) {
    return mapErr(err);
  }
}

/** Save an electricity meter for this Space, optionally as its main one. */
export async function saveMeter(input: {
  meterNumber: string;
  name?: string;
  makeDefault: boolean;
}): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  try {
    const { supabase, userId, workspaceId } = await ctx();
    if (!userId) return { ok: false, error: "Sign in first." };
    assertAssistedPayEnabled(workspaceId);
    const { data, error } = await supabase.rpc("save_meter", {
      p_workspace: workspaceId,
      p_meter: input.meterNumber.replace(/\s/g, ""),
      p_name: input.name?.trim() || null,
      p_make_default: input.makeDefault,
    });
    if (error) {
      return {
        ok: false,
        error: /invalid_meter/i.test(error.message)
          ? "A meter number is 6 to 20 digits."
          : "Could not save the meter.",
      };
    }
    revalidatePath("/pay/new/buy_electricity");
    return { ok: true, id: data as string };
  } catch (err) {
    return mapErr(err);
  }
}

// ---------------------------------------------------------------------------
// Payment templates
// ---------------------------------------------------------------------------

export type TemplateInput = {
  name: string;
  paymentType: string;
  provider?: string;
  sourceAccountId?: string;
  trustedRecipientId?: string;
  recipientName?: string;
  recipientMsisdn?: string;
  merchantCode?: string;
  meterNumber?: string;
  reference?: string;
  defaultAmountMinor?: number;
  note?: string;
  category?: string;
  budgetId?: string;
  serviceCodeId?: string;
};

export async function createTemplate(input: TemplateInput): Promise<PayResult> {
  try {
    const { supabase, userId, workspaceId } = await ctx();
    if (!userId) return { ok: false, error: "Sign in first." };
    if (!isPaymentTemplatesEnabled(workspaceId)) {
      throw new FeatureDisabledError("payment_templates");
    }
    if (!input.name.trim()) {
      return { ok: false, error: "Give the template a name." };
    }
    if (!isPaymentType(input.paymentType)) {
      return { ok: false, error: "Unknown payment type." };
    }
    const norm = input.recipientMsisdn
      ? normalizeRwandaMsisdn(input.recipientMsisdn)
      : { normalized: null, display: "" };

    // Non-secret snapshot only. The DB trigger also rejects pin/otp/etc.
    const recipient_snapshot: Record<string, unknown> = {};
    if (input.recipientName) {
      recipient_snapshot.name = input.recipientName.trim();
    }
    if (norm.normalized) {
      recipient_snapshot.msisdn_masked = maskMsisdn(norm.normalized);
    }
    if (input.merchantCode) {
      recipient_snapshot.merchant_code = input.merchantCode.trim();
    }
    if (input.meterNumber) {
      recipient_snapshot.meter_number = input.meterNumber.trim();
    }
    if (input.reference) recipient_snapshot.reference = input.reference.trim();

    const { error } = await supabase.from("payment_templates").insert({
      workspace_id: workspaceId,
      created_by: userId,
      name: input.name.trim(),
      payment_type: input.paymentType,
      provider: input.provider ?? null,
      source_account_id: input.sourceAccountId ?? null,
      trusted_recipient_id: input.trustedRecipientId ?? null,
      recipient_snapshot,
      default_amount_minor:
        input.defaultAmountMinor && input.defaultAmountMinor > 0
          ? input.defaultAmountMinor
          : null,
      note: input.note?.trim() || null,
      category: input.category?.trim() || null,
      budget_id: input.budgetId ?? null,
      service_code_id: input.serviceCodeId ?? null,
    });
    if (error) {
      if (/payment_secret_forbidden/i.test(error.message)) {
        return {
          ok: false,
          error: "A template can't store a PIN or other secret.",
        };
      }
      return { ok: false, error: "Could not save the template." };
    }
    revalidatePath("/pay/templates");
    return { ok: true };
  } catch (err) {
    return mapErr(err);
  }
}

export async function deleteTemplate(id: string): Promise<PayResult> {
  try {
    const { supabase, workspaceId } = await ctx();
    if (!isPaymentTemplatesEnabled(workspaceId)) {
      throw new FeatureDisabledError("payment_templates");
    }
    const { error } = await supabase.from("payment_templates").delete().eq(
      "id",
      id,
    );
    if (error) return { ok: false, error: "Could not delete the template." };
    revalidatePath("/pay/templates");
    return { ok: true };
  } catch (err) {
    return mapErr(err);
  }
}

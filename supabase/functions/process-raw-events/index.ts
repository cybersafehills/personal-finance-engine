// Raw-events processor - turns `pending` capture `raw_financial_events` rows
// into `transactions` via the shared normalization pipeline
// (supabase/functions/_shared/ingestion-pipeline.ts). ADR 0009 §2.
//
// Two gates, both required (see lib.ts authorizeProcessorRequest):
//   DEVICE_PAIRING_V2 = enabled
//   RAW_EVENTS_PROCESSOR_SECRET (>= 32 chars) in the X-Processor-Secret header
// Missing either → 404 / 401 no-op. Safe to invoke on a schedule or by hand;
// every row it cannot finish is retried on the next tick.
//
// This function does NOT touch ingest-momo. `momo_messages` is reused as the
// raw-SMS store for the capture channel (source='iphone_capture_v2').

import { ownerOfSender } from "../_shared/message-reader/sender.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { withErrorReports } from "../_shared/error-report.ts";
import { evaluatePolicies } from "../ingest-momo/policy-engine.ts";
import {
  normalizeInboundMessage,
  type PipelineDeps,
  type PipelineRoute,
} from "../_shared/ingestion-pipeline.ts";
import { dayAround } from "../_shared/same-movement.ts";
import {
  authorizeProcessorRequest,
  CAPTURE_SOURCE,
  decideParseStatus,
  readAgain,
} from "./lib.ts";
import { type Keyring, parseKeyring } from "../_shared/sensitive-crypto.ts";
import { processUtilityReceipt } from "./utility.ts";
import { openQuestion } from "../_shared/message-reader/open-question.ts";
import { findWalletFor } from "../_shared/message-reader/wallet-lookup.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ??
  "";
const BATCH_LIMIT = 20;
const SMS_RECONCILIATION_ENABLED =
  Deno.env.get("SMS_RECONCILIATION_ENABLED") === "true";

// Encrypted keeping of prepaid-electricity tokens (ADR 0020): off unless
// UTILITY_TOKEN_CAPTURE_ENABLED === "true" AND SENSITIVE_DATA_KEYRING is a valid
// keyring. Otherwise the receipt is still recorded, the token is not kept.
const UTILITY_TOKEN_CAPTURE_ENABLED =
  Deno.env.get("UTILITY_TOKEN_CAPTURE_ENABLED") === "true";
let SENSITIVE_RING: Keyring | null = null;
try {
  SENSITIVE_RING = await parseKeyring(Deno.env.get("SENSITIVE_DATA_KEYRING"));
} catch {
  console.error(JSON.stringify({ event: "sensitive_keyring_invalid" }));
}

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

function json(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });
}

type ClaimedRow = {
  id: string;
  ingestion_connection_id: string;
  connector_installation_id: string | null;
  device_credential_id: string | null;
  financial_source_id: string | null;
  provider_key: string | null;
  payload_hash: string;
  received_at: string;
  raw_payload: Record<string, unknown>;
};

function buildDeps(): PipelineDeps {
  return {
    chooseWallet: (boundAccountId, owner, clues) =>
      findWalletFor(supabase, boundAccountId, owner, clues),
    findActiveAccount: async (accountId) => {
      const { data, error } = await supabase
        .from("accounts")
        .select(
          "id, workspace_id, is_active, archived_at, financial_source_id, financial_sources(masked_identifier)",
        )
        .eq("id", accountId)
        .maybeSingle();
      if (error) throw new Error("account_lookup_failed");
      if (!data) return null;
      const embedded = (data as Record<string, unknown>).financial_sources;
      const src = Array.isArray(embedded) ? embedded[0] : embedded;
      const masked =
        src && typeof src === "object" && "masked_identifier" in src
          ? ((src as { masked_identifier: string | null }).masked_identifier ??
            null)
          : null;
      return {
        id: data.id as string,
        workspace_id: data.workspace_id as string,
        is_active: data.is_active as boolean,
        archived_at: data.archived_at as string | null,
        financial_source_id: (data.financial_source_id as string | null) ??
          null,
        source_masked_identifier: masked,
      };
    },
    findTransactionByExternalId: async (externalId, workspaceId) => {
      const { data, error } = await supabase
        .from("transactions")
        .select("id")
        .eq("external_transaction_id", externalId)
        .eq("workspace_id", workspaceId)
        .maybeSingle();
      if (error) throw new Error("transaction_lookup_failed");
      return data ? { id: data.id as string } : null;
    },
    findRecordedNear: async (near) => {
      const { from, to } = dayAround(near.occurredAt);
      const { data, error } = await supabase
        .from("transactions")
        .select(
          "id, external_transaction_id, balance_after_rwf, dedupe_fingerprint, occurred_at, metadata",
        )
        .eq("account_id", near.walletId)
        .eq("source", "bank_sms")
        .eq("status", "success")
        .eq("direction", near.direction)
        .eq("amount_rwf", near.amountRwf)
        .neq("dedupe_state", "merged")
        .gte("occurred_at", from)
        .lte("occurred_at", to);
      if (error) throw new Error("recorded_near_failed");
      return (data ?? []).map((t) => ({
        id: t.id as string,
        externalId: t.external_transaction_id as string | null,
        balanceAfter: t.balance_after_rwf === null
          ? null
          : Number(t.balance_after_rwf),
        fingerprint: t.dedupe_fingerprint as string | null,
        occurredAt: t.occurred_at as string,
        timeFrom: (t.metadata as { occurred_at_from?: string } | null)
          ?.occurred_at_from ?? null,
      }));
    },
    classify: (input) => evaluatePolicies(supabase, input),
    computeFingerprint: async (args) => {
      const { data, error } = await supabase.rpc(
        "compute_transaction_fingerprint",
        args,
      );
      if (error || typeof data !== "string" || data.length === 0) return null;
      return data;
    },
    countDuplicateCandidates: async (fingerprint, workspaceId) => {
      const { data, error } = await supabase.rpc(
        "transaction_duplicate_candidates",
        {
          p_fingerprint: fingerprint,
          p_exclude_id: null,
          p_workspace_id: workspaceId,
        },
      );
      if (error) return -1;
      return Array.isArray(data) ? data.length : 0;
    },
    insertTransaction: async (row) => {
      const { data, error } = await supabase
        .from("transactions")
        .insert(row)
        .select("id")
        .single();
      if (error || !data) {
        return { ok: false, message: error?.message ?? null };
      }
      return { ok: true, id: data.id as string };
    },
    finalizeRawEvent: async (rawEventId, patch) => {
      await supabase
        .from("raw_financial_events")
        .update({
          parse_status: patch.parseStatus,
          canonical_transaction_id: patch.canonicalTransactionId ?? null,
          ...(patch.financialSourceId
            ? { financial_source_id: patch.financialSourceId }
            : {}),
        })
        .eq("id", rawEventId);
    },
    markMomoMessage: async (id, status) => {
      await supabase
        .from("momo_messages")
        .update({ processing_status: status })
        .eq("id", id);
    },
    openQuestion: (momoMessageId, question) =>
      openQuestion(supabase, momoMessageId, question),
    insertProcessingError: async (momoMessageId, e) => {
      await supabase.from("processing_errors").insert({
        momo_message_id: momoMessageId,
        stage: e.stage,
        error_code: e.errorCode,
        error_message: e.errorMessage,
        parser_version: "momo-parser-v1.1",
        error_details: e.details,
      });
    },
    insertCategoryHistory: async (
      { transactionId, workspaceId, classification },
    ) => {
      await supabase.from("transaction_category_history").insert({
        transaction_id: transactionId,
        workspace_id: workspaceId,
        new_category: classification.category,
        new_subcategory: classification.subcategory,
        new_category_source: classification.categorySource ?? "system",
        new_category_confidence: classification.categoryConfidence,
        new_decision_status: classification.decisionStatus,
        decision_reason: classification.explanation,
        policy_id: classification.matchedPolicyId,
        actor_type: "ingestion_engine",
        engine_version: "policy-engine@2",
      });
    },
    reconcilePaymentIntents: SMS_RECONCILIATION_ENABLED
      ? async (transactionId) => {
        const mode = Deno.env.get("SMS_RECONCILIATION_MODE") === "apply"
          ? "apply"
          : "observe";
        await supabase.rpc("reconcile_transaction_with_payment_intents", {
          p_transaction_id: transactionId,
          p_mode: mode,
        });
      }
      : undefined,
    sweepBudgetThresholds: async (workspaceId) => {
      await supabase.rpc("sweep_budget_thresholds", {
        p_workspace_id: workspaceId,
      });
    },
    // Keeps People & merchants current as messages arrive. The function only
    // looks at not-yet-sorted rows, so it is cheap once caught up; a failure is
    // swallowed by the pipeline (best effort) and never blocks ingestion.
    sortCounterparties: async (workspaceId) => {
      const { error } = await supabase.rpc("backfill_counterparties", {
        p_workspace_id: workspaceId,
      });
      if (error) throw new Error(error.message);
    },
    touchConnection: async (connectionId) => {
      await supabase
        .from("ingestion_connections")
        .update({ last_used_at: new Date().toISOString() })
        .eq("id", connectionId);
    },
  };
}

async function processRow(
  row: ClaimedRow,
  deps: PipelineDeps,
  batch: ReadonlySet<string>,
): Promise<"processed" | "superseded" | "failed" | "retried"> {
  if (
    row.provider_key === "bank_sms" && !(await earlierOnesDone(row, batch))
  ) {
    await supabase.from("raw_financial_events")
      .update({ parse_status: "pending" }).eq("id", row.id);
    return "retried";
  }
  const rawPayload = row.raw_payload ?? {};
  const rawMessage = typeof rawPayload.raw_message === "string"
    ? rawPayload.raw_message
    : "";
  const deviceReceivedAt = typeof rawPayload.device_received_at === "string"
    ? rawPayload.device_received_at
    : null;
  const attempts = typeof rawPayload.processor_attempts === "number"
    ? rawPayload.processor_attempts
    : 0;

  if (!rawMessage) {
    await supabase.from("raw_financial_events").update({
      parse_status: "failed",
    })
      .eq("id", row.id);
    return "failed";
  }

  // Route: account + workspace come from the legacy ingestion connection this
  // capture credential is mapped to (the same routing ingest-momo uses).
  const { data: conn, error: connError } = await supabase
    .from("ingestion_connections")
    .select("account_id, workspace_id")
    .eq("id", row.ingestion_connection_id)
    .maybeSingle();
  if (connError) throw new Error("connection_lookup_failed");
  if (!conn?.account_id) {
    await supabase.from("raw_financial_events").update({
      parse_status: "failed",
    })
      .eq("id", row.id);
    return "failed";
  }

  // A prepaid-electricity receipt is not a transaction: it is recorded as a
  // utility_receipts row that the database links to the MoMo payment.
  if (row.provider_key === "utility_receipt") {
    const outcome = await processUtilityReceipt({
      rawMessage,
      deviceReceivedAt,
      eventReceivedAt: row.received_at,
      workspaceId: conn.workspace_id as string,
      attempts,
      captureEnabled: UTILITY_TOKEN_CAPTURE_ENABLED,
      ring: SENSITIVE_RING,
      deps: {
        storeReceipt: async (a) => {
          const { data, error } = await supabase.rpc("store_utility_receipt", {
            p_id: a.id,
            p_workspace_id: a.workspaceId,
            p_format: a.format,
            p_amount_rwf: a.amountRwf,
            p_kwh_milli: a.kwhMilli,
            p_meter_last4: a.meterLast4,
            p_vendor_ref_hash: a.vendorRefHash,
            p_receipt_at: a.receiptAt,
            p_token_key_id: a.tokenKeyId,
            p_token_nonce: a.tokenNonce,
            p_token_ciphertext: a.tokenCiphertext,
          });
          const first = Array.isArray(data) ? data[0] : null;
          if (error || !first) return { ok: false };
          return {
            ok: true,
            created: first.created === true,
            status: String(first.status),
          };
        },
        finalize: async (patch) => {
          await supabase.from("raw_financial_events").update({
            parse_status: patch.parseStatus,
            // the evidence row keeps the message with the token removed
            raw_payload: patch.rawMessage === null
              ? rawPayload
              : { ...rawPayload, raw_message: patch.rawMessage },
          }).eq("id", row.id);
        },
      },
    });
    // Outcome only - never a value.
    console.log(JSON.stringify({ event: "utility_receipt", outcome }));
    if (outcome === "retried") {
      await supabase.from("raw_financial_events").update({
        parse_status: "pending",
        raw_payload: { ...rawPayload, processor_attempts: attempts + 1 },
      }).eq("id", row.id);
    } else if (outcome === "failed" && attempts + 1 >= 5) {
      await supabase.from("raw_financial_events").update({
        parse_status: "rejected",
      }).eq("id", row.id);
    }
    return outcome;
  }

  // Synthesize the momo_messages evidence row (reused as the raw-SMS store).
  const { data: mm, error: mmError } = await supabase
    .from("momo_messages")
    .insert({
      source: CAPTURE_SOURCE,
      ingestion_connection_id: row.ingestion_connection_id,
      raw_message: rawMessage,
      message_fingerprint: row.payload_hash,
      device_received_at: deviceReceivedAt,
      processing_status: "processing",
      parser_version: "momo-parser-v1.1",
      parse_attempts: 1,
      last_parse_attempt_at: new Date().toISOString(),
      metadata: { ingestion_source: "iphone_capture_v2" },
    })
    .select("id")
    .maybeSingle();

  let momoMessageId: string;
  if (mm?.id) {
    momoMessageId = mm.id as string;
  } else if (mmError?.code === "23505") {
    // Already stored: by the legacy Shortcut, or by an attempt of ours that
    // stopped before it recorded the payment.
    // A failed lookup is not an answer: thrown, so the message is tried again.
    const { data: existing, error: existingError } = await supabase
      .from("momo_messages")
      .select(
        "id, processing_status, source, parse_attempts, last_parse_attempt_at",
      )
      .eq("ingestion_connection_id", row.ingestion_connection_id)
      .eq("message_fingerprint", row.payload_hash)
      .maybeSingle();
    if (existingError) throw new Error("earlier_attempt_lookup_failed");
    const { data: txn, error: txnError } = existing?.id
      ? await supabase.from("transactions").select("id").eq(
        "momo_message_id",
        existing.id,
      ).maybeSingle()
      : { data: null, error: null };
    if (txnError) throw new Error("earlier_transaction_lookup_failed");
    const next = readAgain(existing, txn?.id);
    if (next === "give_up") {
      await supabase.from("momo_messages").update({
        processing_status: "failed",
      }).eq("id", existing!.id);
      await supabase.from("raw_financial_events").update({
        parse_status: "failed",
      }).eq("id", row.id);
      return "failed";
    }
    if (next === "wait") {
      const { error } = await supabase.from("raw_financial_events").update({
        parse_status: "pending",
      }).eq("id", row.id);
      if (error) throw new Error("requeue_failed");
      return "retried";
    }
    if (next === "done") {
      // The run stopped just after saving the transaction.
      if (txn?.id && existing?.processing_status === "processing") {
        await supabase.from("momo_messages").update({
          processing_status: "processed",
        }).eq("id", existing.id);
      }
      await supabase.from("raw_financial_events").update({
        parse_status: "superseded",
        canonical_transaction_id: (txn?.id as string | null) ?? null,
      }).eq("id", row.id);
      return "superseded";
    }
    // Claimed only as it was found, so two runs cannot both take it.
    const { data: reclaimed } = await supabase
      .from("momo_messages")
      .update({
        processing_status: "processing",
        parse_attempts: (existing!.parse_attempts ?? 0) + 1,
        last_parse_attempt_at: new Date().toISOString(),
      })
      .eq("id", existing!.id)
      .eq("processing_status", existing!.processing_status)
      .eq("parse_attempts", existing!.parse_attempts)
      .select("id")
      .maybeSingle();
    // Not taken is not the same as done: looked at again on the next run.
    if (!reclaimed?.id) throw new Error("reclaim_failed");
    momoMessageId = reclaimed.id as string;
  } else {
    await supabase.from("raw_financial_events").update({
      parse_status: attempts + 1 >= 5 ? "failed" : "pending",
      raw_payload: { ...rawPayload, processor_attempts: attempts + 1 },
    }).eq("id", row.id);
    return attempts + 1 >= 5 ? "failed" : "retried";
  }

  const route: PipelineRoute = {
    workspaceId: conn.workspace_id as string,
    accountId: conn.account_id as string,
    ingestionConnectionId: row.ingestion_connection_id,
    financialSourceId: row.financial_source_id,
    sourceMaskedIdentifier: null,
  };

  const result = await normalizeInboundMessage(
    {
      rawMessage,
      deviceReceivedAt,
      providerKey: row.provider_key ?? "mtn_momo",
      sender: ownerOfSender(rawPayload.sender_provider),
    },
    route,
    { momoMessageId, rawFinancialEventId: row.id },
    deps,
  );

  const decision = decideParseStatus(result, attempts);
  const patch: Record<string, unknown> = { parse_status: decision.parseStatus };
  if (decision.bucket === "retried") {
    patch.raw_payload = { ...rawPayload, processor_attempts: attempts + 1 };
  }
  await supabase.from("raw_financial_events").update(patch).eq("id", row.id);
  return decision.bucket;
}

/**
 * A bank's receipt and its alert reach the phone in the same second, and each
 * starts its own run. Read at the same moment, neither would see the other. So
 * the later one waits for the earlier ones of the same phone. Those in this
 * run's own batch are read one after the other anyway.
 *
 * False when they are still not done: the message goes back in the queue, and
 * the next run takes it. Never for more than two minutes, so that one stuck
 * message cannot hold back the others.
 */
async function earlierOnesDone(
  row: ClaimedRow,
  batch: ReadonlySet<string>,
): Promise<boolean> {
  const { data: me } = await supabase.from("raw_financial_events")
    .select("created_at").eq("id", row.id).single();
  if (!me) return true;
  const mine = Date.parse(me.created_at as string);
  for (let tries = 0; tries < 20; tries++) {
    if (Date.now() - mine > 120_000) return true;
    const { data, error } = await supabase.from("raw_financial_events")
      .select("id, created_at")
      .eq("ingestion_connection_id", row.ingestion_connection_id)
      .eq("provider_key", "bank_sms")
      .in("parse_status", ["pending", "processing"])
      .gte("created_at", new Date(mine - 60_000).toISOString())
      .lte("created_at", me.created_at as string);
    const waiting = (data ?? []).some((e) =>
      !batch.has(e.id as string) &&
      (e.created_at !== me.created_at || (e.id as string) < row.id)
    );
    if (error || !waiting) return true;
    await new Promise((done) => setTimeout(done, 250));
  }
  return false;
}

const handle = async (request: Request) => {
  const auth = authorizeProcessorRequest(
    request,
    (k) => Deno.env.get(k) ?? undefined,
  );
  if (auth === "method_not_allowed") {
    return json({ ok: false, error: auth }, 405);
  }
  if (auth === "not_found") return json({ ok: false, error: "not_found" }, 404);
  if (auth !== "ok") {
    if (auth === "secret_not_configured") {
      console.error(
        "process-raw-events: RAW_EVENTS_PROCESSOR_SECRET is not set",
      );
    }
    return json({ ok: false, error: "unauthorized" }, 401);
  }

  try {
    await supabase.rpc("release_stale_processing_capture_events", {});

    const { data: rows, error } = await supabase.rpc(
      "claim_pending_capture_events",
      { p_limit: BATCH_LIMIT },
    );
    if (error) {
      console.error("claim_pending_capture_events failed:", error.message);
      return json({ ok: false, error: "claim_failed" }, 500);
    }

    const claimed = (rows ?? []) as ClaimedRow[];
    const deps = buildDeps();
    const batch = new Set(claimed.map((row) => row.id));
    const tally = { processed: 0, superseded: 0, failed: 0, retried: 0 };
    for (const row of claimed) {
      try {
        tally[await processRow(row, deps, batch)]++;
      } catch (err) {
        console.error(JSON.stringify({
          event: "process_row_threw",
          row_suffix: row.id.slice(-8),
          message: err instanceof Error ? err.message.slice(0, 120) : "unknown",
        }));
        await supabase.from("raw_financial_events").update({
          parse_status: "pending",
        }).eq("id", row.id);
        tally.retried++;
      }
    }

    return json({ ok: true, claimed: claimed.length, ...tally });
  } catch (err) {
    console.error(JSON.stringify({
      event: "process_raw_events_unhandled",
      message: err instanceof Error ? err.message.slice(0, 120) : "unknown",
    }));
    return json({ ok: false, error: "internal_error" }, 500);
  }
};

Deno.serve(withErrorReports("process-raw-events", handle));

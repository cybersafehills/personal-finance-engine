import "server-only";
import type { TrialRecord } from "../../shared/billing/trials.ts";
import { supabaseServer } from "../supabase-server";
import { nextParked, type ParkedQuery } from "./parked-queue.ts";
import type { BillingStore } from "./process-apple.ts";

// Postgres implementation of BillingStore, using the service role. The database
// master switch (subscription_provider_controls.enabled) is checked inside
// apply_verified_subscription_event and refuses with "billing_unavailable".
export function supabaseBillingStore(): BillingStore {
  const db = supabaseServer();
  return {
    async applyVerified({ intentId, args, environment }) {
      const { data, error } = await db.rpc("apply_verified_subscription_event", {
        p_intent: intentId, p_provider: "apple", p_event_id: args.eventId, p_subscription_ref: args.subscriptionRef,
        p_product: args.productId, p_status: args.status, p_period_end: args.periodEnd, p_occurred_at: args.occurredAt, p_environment: environment,
      });
      if (error) throw { message: error.message, code: error.code };
      return data as "applied" | "duplicate" | "stale";
    },
    async intentOwner(intentId) {
      const { data, error } = await db.from("subscription_purchase_intents").select("user_id,workspace_id").eq("id", intentId).eq("provider", "apple").maybeSingle();
      if (error) return null; // a malformed uuid is simply not an intent
      return data ? { userId: data.user_id, workspaceId: data.workspace_id } : null;
    },
    async subscription(originalTransactionId) {
      const { data, error } = await db.from("verified_subscriptions").select("user_id,workspace_id,status,period_end")
        .eq("provider", "apple").eq("provider_subscription_id", originalTransactionId).maybeSingle();
      if (error) throw error;
      if (!data) return null;
      const intent = await db.from("subscription_purchase_intents").select("id").eq("provider", "apple")
        .eq("user_id", data.user_id).eq("workspace_id", data.workspace_id).order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (intent.error) throw intent.error;
      return { userId: data.user_id, workspaceId: data.workspace_id, status: data.status, periodEnd: data.period_end, intentId: intent.data?.id ?? null };
    },
    async hasLaterPaidPeriod(originalTransactionId, transactionId, periodStart) {
      const { data, error } = await db.from("billing_transactions").select("transaction_id,kind,period_start")
        .eq("provider", "apple").eq("original_transaction_id", originalTransactionId).neq("transaction_id", transactionId);
      if (error) throw error;
      const rows = data ?? [];
      const returned = new Set(rows.filter((r) => r.kind === "refund" || r.kind === "revoke").map((r) => r.transaction_id));
      return rows.some((r) => r.period_start && Date.parse(r.period_start) > Date.parse(periodStart) && !returned.has(r.transaction_id));
    },
    async trialHistory(userId, workspaceId) {
      type Row = { user_id: string; started_at: string; verified_subscriptions: { workspace_id: string; provider: string; provider_subscription_id: string; product_id: string } | null };
      const cols = "user_id,started_at,verified_subscriptions(workspace_id,provider,provider_subscription_id,product_id)";
      const rows: Row[] = [];
      const byUser = await db.from("subscription_trial_history").select(cols).eq("user_id", userId);
      if (byUser.error) throw byUser.error;
      rows.push(...((byUser.data ?? []) as unknown as Row[]));
      if (workspaceId) {
        const subs = await db.from("verified_subscriptions").select("id").eq("workspace_id", workspaceId);
        if (subs.error) throw subs.error;
        const ids = (subs.data ?? []).map((r) => r.id);
        if (ids.length) {
          const byWs = await db.from("subscription_trial_history").select(cols).in("subscription_id", ids);
          if (byWs.error) throw byWs.error;
          rows.push(...((byWs.data ?? []) as unknown as Row[]));
        }
      }
      return rows.map((r): TrialRecord => ({
        provider: (r.verified_subscriptions?.provider ?? "apple") as TrialRecord["provider"], userId: r.user_id,
        workspaceId: r.verified_subscriptions?.workspace_id ?? null,
        originalTransactionId: r.verified_subscriptions?.provider_subscription_id ?? null,
        productKey: (r.verified_subscriptions?.product_id ?? "personal_weekly") as TrialRecord["productKey"], startedAt: r.started_at,
      }));
    },
    async recordLedger(row) {
      const { error } = await db.rpc("billing_record_transaction", {
        p_provider: row.provider, p_transaction_id: row.transactionId, p_original_transaction_id: row.originalTransactionId,
        p_product_key: row.productKey, p_kind: row.kind, p_environment: row.environment, p_period_start: row.periodStart, p_period_end: row.periodEnd,
      });
      if (error) throw error;
    },
    async audit(entry) {
      const { error } = await db.rpc("billing_record_audit", {
        p_provider: "apple", p_original_transaction_id: entry.originalTransactionId, p_action: entry.action, p_detail: entry.detail,
      });
      if (error) throw error;
    },
    async park(p) {
      const { error } = await db.rpc("billing_park_event", {
        p_provider: p.provider, p_event_id: p.eventId, p_original_transaction_id: p.originalTransactionId,
        p_reason: p.reason, p_kind: p.kind, p_signed_payload: p.signedPayload,
      });
      if (error) throw error;
    },
    async openParked(limit) {
      const { data, error } = await nextParked(db.from("billing_parked_events")
        .select("id,provider,event_id,original_transaction_id,reason,kind,signed_payload") as unknown as ParkedQuery, limit);
      if (error) throw error;
      return ((data ?? []) as { id: number; provider: "apple"; event_id: string; original_transaction_id: string | null; reason: string; kind: "notification" | "client_transaction"; signed_payload: string }[])
        .map((r) => ({ id: r.id, provider: r.provider, eventId: r.event_id, originalTransactionId: r.original_transaction_id, reason: r.reason, kind: r.kind, signedPayload: r.signed_payload }));
    },
    async resolveParked(id, resolution) {
      const { error } = await db.rpc("billing_resolve_parked_event", { p_id: id, p_resolution: resolution });
      if (error) throw error;
    },
    async noteParkedAttempt(id, reason) {
      const { error } = await db.rpc("billing_note_parked_attempt", { p_id: id, p_reason: reason });
      if (error) throw error;
    },
  };
}

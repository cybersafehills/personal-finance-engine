import "server-only";

import { supabaseServer } from "../supabase-server";
import type { CreditPurchaseStore, PacksForSale } from "./purchases.ts";

// Postgres implementation of CreditPurchaseStore (migration 20270325000200), with the service role:
// the caller has already verified the store purchase and who it belongs to. The database checks the
// switches (credit_controls, credit_purchase_controls), the pack and idempotency itself.
export function supabaseCreditPurchaseStore(): CreditPurchaseStore {
  const db = supabaseServer();
  return {
    async packsForSale(provider) {
      const { data, error } = await db.rpc("credit_packs_for_sale", { p_provider: provider });
      if (error) throw { message: error.message };
      return parsePacksForSale(data);
    },
    async grant(p) {
      const { data, error } = await db.rpc("credit_purchase_grant", {
        p_provider: p.provider, p_user: p.userId, p_product: p.productId, p_transaction_ref: p.transactionRef,
        p_environment: p.environment, p_revoked: p.revoked,
      });
      if (error) throw { message: error.message };
      const d = (data ?? {}) as Record<string, unknown>;
      return { status: d.status as "granted" | "duplicate" | "refunded", credits: Number(d.credits ?? 0), balance: Number(d.balance ?? 0) };
    },
    async refund(r) {
      const { data, error } = await db.rpc("credit_purchase_refund", {
        p_provider: r.provider, p_transaction_ref: r.transactionRef, p_user: r.userId, p_product: r.productId,
        p_environment: r.environment, p_reason: r.reason,
      });
      if (error) throw { message: error.message };
      const d = (data ?? {}) as Record<string, unknown>;
      return { status: d.status as "refunded" | "duplicate" | "recorded", removed: Number(d.removed ?? 0) };
    },
  };
}

function parsePacksForSale(raw: unknown): PacksForSale {
  const d = (raw ?? {}) as Record<string, unknown>;
  const packs = (Array.isArray(d.packs) ? d.packs : []).flatMap((p) => {
    const r = p as Record<string, unknown>;
    return typeof r.product_id === "string" && typeof r.credits === "number"
      ? [{ productId: r.product_id, credits: r.credits, label: typeof r.label === "string" ? r.label : `${r.credits} credits` }] : [];
  });
  const productIds = (Array.isArray(d.product_ids) ? d.product_ids : []).filter((x): x is string => typeof x === "string");
  return { on: d.on === true, packs, productIds };
}

import { bearerGet, bearerPost, type BearerResponse } from "@/api/bearer";
import { getMessages } from "@/i18n";

import type { NativeStore, StoreTransaction } from "../plan/apple-store";
import { creditAmount } from "./words";

// OneLedger Credit packs through the App Store (StoreKit 2 consumables), iOS only. Same order as
// subscriptions (features/plan/apple-store.ts):
//   server lists packs -> Apple's sheet (appAccountToken = the person's user id)
//   -> signed transaction to the server -> finish ONLY after the server confirmed.
// A crash, a lost connection or a refusal (e.g. credits switched off after paying) leaves the
// transaction unfinished, so Apple hands it back and processUnfinished() sends it again; the server
// grants once per Apple transaction id, so nothing is granted twice.
//
// Shown only when the server lists active packs, credits are on, Apple returns a price for them, and
// the installed app build has the `consumables` native function (added with this feature: an older
// dev-client/production build simply shows no Buy credits section).

export type CreditPack = { productId: string; credits: number; label: string; displayPrice: string };
type ServerPack = { productId: string; credits: number; label: string };

/** The native functions this needs: the subscription bridge plus `consumables` (new in this build). */
export type PackNativeStore = Pick<NativeStore, "purchase" | "unfinished" | "finish"> & {
  consumables?: (ids: string[]) => Promise<{ id: string; displayPrice: string; currencyCode: string }[]>;
};

export type BuyResult =
  | { status: "added"; credits: number; message: string }
  | { status: "cancelled" }
  | { status: "pending"; message: string }
  | { status: "failed"; message: string };

const words = () => getMessages().paid.buy;
/** The server's refusal, by code, in the person's language; null for anything else. */
function refusal(b: Record<string, unknown> | null): string | null {
  if (b?.error === "belongs_to_another_account") return words().otherAccount;
  if (b?.error === "not_added_yet") return words().notAddedYet;
  return null;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const body = (r: BearerResponse): Record<string, unknown> | null => (r.kind === "response" && isRecord(r.body) ? r.body : null);

export function parsePacksResponse(r: BearerResponse): { packs: ServerPack[]; productIds: string[] } {
  const b = body(r);
  if (r.kind !== "response" || r.status !== 200 || !b || b.ok !== true) return { packs: [], productIds: [] };
  const productIds = (Array.isArray(b.productIds) ? b.productIds : []).filter((x): x is string => typeof x === "string");
  const packs = b.on === true && Array.isArray(b.packs)
    ? b.packs.flatMap((p) => isRecord(p) && typeof p.productId === "string" && typeof p.credits === "number" && Number.isSafeInteger(p.credits) && p.credits > 0
        ? [{ productId: p.productId, credits: p.credits, label: typeof p.label === "string" ? p.label : `${p.credits} credits` }] : [])
    : [];
  return { packs, productIds };
}

export type CreditPackStore = {
  /** Asks the server which packs are for sale and Apple for their prices. Safe to call again. */
  refresh(): Promise<void>;
  packs(): CreditPack[];
  buy(productId: string): Promise<BuyResult>;
  /** Re-sends every pack purchase the server has not confirmed. Runs at start and on return. */
  processUnfinished(): Promise<void>;
  onTransaction(t: StoreTransaction): Promise<void>;
  /** Called after credits were added, so screens re-read the balance. */
  subscribe(listener: () => void): () => void;
};

export function createCreditPackStore(native: PackNativeStore, userId: string): CreditPackStore {
  let forSale: CreditPack[] = [];
  /** Every pack product id the server knows (active or not), for re-sending unfinished purchases. */
  let known: string[] = [];
  let buying = false;
  const listeners = new Set<() => void>();
  const changed = () => listeners.forEach((l) => l());
  const sending = new Map<string, Promise<{ ok: true; credits: number } | { ok: false; message: string | null }>>();

  function submit(t: StoreTransaction) {
    const running = sending.get(t.transactionId);
    if (running) return running;
    const work = (async () => {
      const r = await bearerPost("/api/mobile/credits/apple/transaction", { signedTransaction: t.signedTransaction });
      const b = body(r);
      if (r.kind === "response" && r.status === 200 && b?.ok === true) {
        // Confirmed (granted, already granted, or refunded by Apple): only now is it finished.
        await native.finish(t.transactionId);
        changed();
        return { ok: true as const, credits: b.status === "granted" && typeof b.credits === "number" ? b.credits : 0 };
      }
      return { ok: false as const, message: refusal(b) };
    })().finally(() => { sending.delete(t.transactionId); });
    sending.set(t.transactionId, work);
    return work;
  }

  return {
    async refresh() {
      if (typeof native.consumables !== "function") { forSale = []; return; }
      const r = await bearerGet("/api/mobile/credits/packs?provider=apple");
      // Only a real answer changes what we knew.
      if (r.kind !== "response") return;
      const { packs, productIds } = parsePacksResponse(r);
      known = productIds;
      if (!packs.length) { forSale = []; changed(); return; }
      const prices = await native.consumables(packs.map((p) => p.productId)).catch(() => []);
      const price = new Map(prices.map((p) => [p.id, p.displayPrice]));
      forSale = packs.flatMap((p) => (price.has(p.productId) ? [{ ...p, displayPrice: price.get(p.productId)! }] : []));
      changed();
    },

    packs: () => forSale,

    async buy(productId) {
      const pack = forSale.find((p) => p.productId === productId);
      if (!pack) return { status: "failed", message: words().packUnavailable };
      if (buying) return { status: "cancelled" };
      buying = true;
      try {
        let result: Awaited<ReturnType<NativeStore["purchase"]>>;
        // The person's own user id ties the payment to them; the server refuses anyone else.
        try { result = await native.purchase(pack.productId, userId); }
        catch { return { status: "failed", message: words().storeFailed }; }
        if (result.status === "pending") return { status: "pending", message: words().pending };
        if (result.status !== "purchased") return { status: "cancelled" };
        const sent = await submit(result.transaction);
        if (sent.ok) return { status: "added", credits: sent.credits, message: words().added(creditAmount(sent.credits || pack.credits)) };
        return { status: "pending", message: sent.message ?? words().noAnswer };
      } finally {
        buying = false;
      }
    },

    async processUnfinished() {
      if (!known.length) return;
      for (const t of await native.unfinished().catch(() => [])) if (known.includes(t.productId)) await submit(t);
    },
    async onTransaction(t) { if (known.includes(t.productId)) await submit(t); },
    subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
  };
}

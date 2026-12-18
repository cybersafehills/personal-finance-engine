import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";

import { bearerGet, bearerPost, type BearerResponse } from "@/api/bearer";
import { appleProductPurchasable, PRODUCTS, productByKey, type BillingProduct } from "../../../../web/shared/billing/products";
import { TIER_BY_COMMERCIAL_PLAN } from "../../../../web/shared/billing/tiers";
import { planHasTrial } from "../../../../web/shared/billing/trials";
import { billingChanged, type BillingProvider, type PurchaseResult } from "./billing";
import type { PlanSelection } from "./catalog";
import { loadPlan } from "./queries";

// App Store subscriptions (StoreKit 2). The order matters:
//   intent from the server -> Apple's purchase sheet -> signed transaction to the server -> finish.
// A transaction is finished only after the server answered, so a crash, a lost connection or a
// restart loses nothing: Apple hands it back and processUnfinished() sends it again.

export type StoreTransaction = { transactionId: string; productId: string; signedTransaction: string };
export type StoreProduct = { id: string; displayPrice: string; currencyCode: string; groupId: string; periodDays: number; trialDays: number | null };
export type NativeStore = {
  products(ids: string[]): Promise<StoreProduct[]>;
  purchase(id: string, accountToken: string): Promise<{ status: "purchased"; transaction: StoreTransaction } | { status: "pending" | "cancelled" }>;
  unfinished(): Promise<StoreTransaction[]>;
  entitlements(): Promise<StoreTransaction[]>;
  latest(ids: string[]): Promise<StoreTransaction | null>;
  finish(transactionId: string): Promise<boolean>;
  sync(): Promise<void>;
  manage(): Promise<void>;
  addListener(event: "onTransaction", listener: (t: StoreTransaction) => void): { remove(): void };
};

export const nativeStore = (): NativeStore | null => (Platform.OS === "ios" ? requireOptionalNativeModule<NativeStore>("OneLedgerStore") : null);

type Submitted =
  | { kind: "confirmed" }
  /** The server kept the payment but could not give access (it is held for review). */
  | { kind: "held" }
  | { kind: "other_account" }
  /** Not answered, or refused: leave the transaction unfinished and try again later. */
  | { kind: "retry"; message: string | null };

const messageOf = (r: BearerResponse): string | null => {
  const m = r.kind === "response" && typeof r.body === "object" && r.body !== null ? (r.body as { message?: unknown }).message : null;
  return typeof m === "string" ? m : null;
};
const field = (r: BearerResponse, key: string): unknown =>
  r.kind === "response" && typeof r.body === "object" && r.body !== null ? (r.body as Record<string, unknown>)[key] : undefined;

const PROCESSING = "Your payment went through. We're still updating your plan. It will appear here shortly, and you won't be charged again.";
const HELD = "Your payment is recorded, but we couldn't add it to this Space. Contact support and we'll sort it out. Please don't buy again.";
const OTHER_ACCOUNT = "This Apple subscription belongs to a different OneLedger account. Sign in to that account to use it.";
const NO_ANSWER = "Couldn't reach OneLedger, so nothing was started or charged. Check your connection and try again.";

export type AppleStore = BillingProvider & {
  /** Asks the server whether it sells, then loads products. Safe to call again. */
  refresh(): Promise<void>;
  /** Sends every payment the server has not confirmed. Runs at start, on sign-in and on return. */
  processUnfinished(): Promise<void>;
  onTransaction(t: StoreTransaction): Promise<void>;
};

export function createAppleStore(native: NativeStore, opts: {
  products?: readonly BillingProduct[];
  wait?: (ms: number) => Promise<void>;
  /** Called after the server changed a plan, so screens re-read it. */
  onPlanChanged?: () => void;
} = {}): AppleStore {
  const planChanged = opts.onPlanChanged ?? billingChanged;
  // Only products on sale that the owner has confirmed in App Store Connect are ever offered or bought.
  const sellable = (opts.products ?? PRODUCTS).filter(appleProductPurchasable);
  const ids = sellable.map(p => p.appleProductId);
  // Every confirmed product, retired ones included (VIP, weekly, yearly): a legacy subscriber's
  // renewals, restores and unfinished payments must still reach the server and be finished.
  const known = (opts.products ?? PRODUCTS).filter(p => p.appleRegistration === "registered").map(p => p.appleProductId);
  const wait = opts.wait ?? ((ms: number) => new Promise<void>(r => setTimeout(r, ms)));
  let loaded = new Map<string, StoreProduct>();
  let serverSells = false;
  let buying = false;
  // One submission per transaction at a time: StoreKit can report the same one twice.
  const sending = new Map<string, Promise<Submitted>>();

  const find = (s: PlanSelection) => {
    const product = productByKey(`${s.plan}_${s.interval}`);
    return product ? loaded.get(product.appleProductId) ?? null : null;
  };

  async function loadProducts() {
    const rows = ids.length ? await native.products(ids) : [];
    loaded = new Map(rows.map(r => [r.id, r]));
  }

  function submit(t: StoreTransaction): Promise<Submitted> {
    const running = sending.get(t.transactionId);
    if (running) return running;
    const work = (async (): Promise<Submitted> => {
      const r = await bearerPost("/api/mobile/billing/apple/transaction", { signedTransaction: t.signedTransaction });
      if (r.kind === "response" && r.status === 200) {
        await native.finish(t.transactionId);
        const status = field(r, "status");
        if (status === "skipped" && field(r, "detail") !== "upgraded_transaction") return { kind: "held" };
        planChanged();
        return { kind: "confirmed" };
      }
      // Unfinished on purpose: the right person signing in on this phone can still claim it.
      if (field(r, "error") === "belongs_to_another_account") return { kind: "other_account" };
      return { kind: "retry", message: messageOf(r) };
    })().finally(() => { sending.delete(t.transactionId); });
    sending.set(t.transactionId, work);
    return work;
  }

  /** The server applied it; wait briefly for the Space's plan to show it. */
  async function confirmed(spaceId: string, selection: PlanSelection): Promise<PurchaseResult> {
    // The tier this purchase gives. "Not free" is not enough: an upgrade starts from a paid tier.
    // Read what billing stored, so free access given by OneLedger never looks like the purchase.
    const expected = TIER_BY_COMMERCIAL_PLAN[selection.plan];
    for (const pause of [0, 1000, 2500]) {
      if (pause) await wait(pause);
      const plan = await loadPlan(spaceId).catch(() => null);
      if (plan?.storedPlan === expected) return { status: "confirmed", trialEndsAt: plan.onTrial ? plan.trialEndsAt : null };
    }
    return { status: "processing", message: PROCESSING };
  }

  const store: AppleStore = {
    ready: () => serverSells && loaded.size > 0,
    offer(selection) {
      const p = find(selection);
      return p ? { price: p.displayPrice, trialDays: planHasTrial(selection.plan) ? p.trialDays : null } : null;
    },

    async refresh() {
      const r = ids.length ? await bearerGet("/api/mobile/config") : null;
      // Only a real answer changes what we knew: a 401, 429 or 500 while Apple's sheet is open must not close the paywall.
      if (r?.kind === "response" && r.status === 200) serverSells = (field(r, "config") as { subscriptions?: unknown } | undefined)?.subscriptions === true;
      if (serverSells) await loadProducts().catch(() => {});
      billingChanged();
    },

    async purchase(selection, spaceId) {
      const product = find(selection);
      if (!product) return { status: "failed", message: "That plan isn't available in the App Store right now. Nothing was charged." };
      if (buying) return { status: "cancelled" };
      buying = true;
      try {
        const latest = await native.latest(known).catch(() => null);
        const intent = await bearerPost("/api/mobile/billing/intents", {
          workspaceId: spaceId, productKey: `${selection.plan}_${selection.interval}`,
          ...(latest ? { currentTransaction: latest.signedTransaction } : {}),
        });
        const token = field(intent, "appAccountToken");
        if (intent.kind !== "response" || intent.status !== 200 || typeof token !== "string") {
          const owesCode = field(intent, "error") === "mfa_required";
          return { status: "failed", message: owesCode ? "Finish two-step verification first. Nothing was charged." : messageOf(intent) ?? NO_ANSWER };
        }
        let result: Awaited<ReturnType<NativeStore["purchase"]>>;
        try { result = await native.purchase(product.id, token); }
        catch {
          // Apple may still have taken the payment; if so it comes back through processUnfinished.
          return { status: "failed", message: "The App Store couldn't complete this purchase. If you were charged, your plan will update by itself." };
        }
        if (result.status !== "purchased") return { status: result.status };
        const sent = await submit(result.transaction);
        // Apple answers a downgrade with the subscription that is still running.
        if (result.transaction.productId !== product.id) return { status: "scheduled" };
        if (sent.kind === "confirmed") return await confirmed(spaceId, selection);
        return { status: "processing", message: sent.kind === "held" ? HELD : sent.kind === "other_account" ? OTHER_ACCOUNT : PROCESSING };
      } finally {
        buying = false;
        // The trial may just have been used.
        void loadProducts().then(billingChanged, () => {});
      }
    },

    async restore() {
      try { await native.sync(); }
      catch { return { restored: false, message: "Couldn't check your purchases with the App Store. Please try again." }; }
      const owned = (await native.entitlements()).filter(t => known.includes(t.productId));
      if (!owned.length) return { restored: false, message: "We found no active subscription for this Apple Account." };
      const results = await Promise.all(owned.map(submit));
      if (results.some(r => r.kind === "confirmed")) return { restored: true, message: "Your subscription is active in the Space it was bought for." };
      if (results.some(r => r.kind === "other_account")) return { restored: false, message: OTHER_ACCOUNT };
      if (results.some(r => r.kind === "held")) return { restored: false, message: HELD };
      return { restored: false, message: "We found your subscription but couldn't reach OneLedger. Please try again." };
    },

    manage: () => native.manage(),

    async processUnfinished() {
      if (!known.length) return;
      for (const t of await native.unfinished().catch(() => [])) if (known.includes(t.productId)) await submit(t);
    },
    async onTransaction(t) { if (known.includes(t.productId)) await submit(t); },
  };
  return store;
}

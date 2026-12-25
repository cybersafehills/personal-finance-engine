import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";

import { bearerGet, bearerPost, type BearerResponse } from "@/api/bearer";
import { getLocale, getMessages, lookup } from "@/i18n";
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
  /** A test (sandbox) payment for a Space that is not set up for tests: no real money, no plan. */
  | { kind: "test_payment" }
  | { kind: "other_account" }
  /** The server could not check Apple's signature. Unfinished, so it is sent again on the next start. */
  | { kind: "unverified" }
  /** Two-step verification is owed. Unfinished, so it goes through once that is done. */
  | { kind: "two_step" }
  /** Not answered: leave the transaction unfinished and try again later. */
  | { kind: "retry" };

/** The server skipped it because it is a test payment. */
const TEST_PAYMENT = new Set<unknown>(["sandbox_space_not_allowed", "sandbox_disabled"]);

const messageOf = (r: BearerResponse): string | null => {
  const m = r.kind === "response" && typeof r.body === "object" && r.body !== null ? (r.body as { message?: unknown }).message : null;
  return typeof m === "string" ? m : null;
};
const field = (r: BearerResponse, key: string): unknown =>
  r.kind === "response" && typeof r.body === "object" && r.body !== null ? (r.body as Record<string, unknown>)[key] : undefined;

// Read when a message is built, so it is in the language chosen at that moment.
const storeWords = () => getMessages().paid.store;

/** Why the server would not start a purchase, before Apple is asked for anything. The server writes English. */
function refusal(r: BearerResponse): string {
  const code = field(r, "error");
  if (code === "mfa_required") return storeWords().twoStep;
  const known = typeof code === "string" ? lookup(storeWords().refusals, code) : undefined;
  return (getLocale() === "en" ? messageOf(r) ?? known : known ?? messageOf(r)) ?? storeWords().noAnswer;
}
/** What to say when Apple has the payment and the server did not give the plan. */
function paidButNot(kind: Exclude<Submitted["kind"], "confirmed" | "retry">): string {
  const w = storeWords();
  return { held: w.held, test_payment: w.testPayment, other_account: w.otherAccount, unverified: w.unverified, two_step: w.paidTwoStep }[kind];
}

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
  // Only products the owner has confirmed in App Store Connect are ever asked for.
  const sellable = (opts.products ?? PRODUCTS).filter(appleProductPurchasable);
  const ids = sellable.map(p => p.appleProductId);
  // Only monthly and yearly are sold. Weekly ids stay in `ids` so an old payment is still recognised.
  const onSale = sellable.filter(p => p.interval !== "weekly").map(p => p.appleProductId);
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
    const rows = onSale.length ? await native.products(onSale) : [];
    loaded = new Map(rows.map(r => [r.id, r]));
  }

  function submit(t: StoreTransaction): Promise<Submitted> {
    const running = sending.get(t.transactionId);
    if (running) return running;
    const work = (async (): Promise<Submitted> => {
      const r = await bearerPost("/api/mobile/billing/apple/transaction", { signedTransaction: t.signedTransaction });
      if (r.kind === "response" && r.status === 200) {
        await native.finish(t.transactionId);
        const status = field(r, "status"), detail = field(r, "detail");
        // Finished all the same: Restore sends it again once the Space can take it.
        if (status === "skipped" && TEST_PAYMENT.has(detail)) return { kind: "test_payment" };
        if (status === "skipped" && detail !== "upgraded_transaction") return { kind: "held" };
        planChanged();
        return { kind: "confirmed" };
      }
      // Unfinished on purpose: the right person signing in on this phone can still claim it.
      if (field(r, "error") === "belongs_to_another_account") return { kind: "other_account" };
      if (field(r, "error") === "rejected") return { kind: "unverified" };
      if (field(r, "error") === "mfa_required") return { kind: "two_step" };
      return { kind: "retry" };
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
    return { status: "processing", message: storeWords().processing };
  }

  const store: AppleStore = {
    ready: () => serverSells && loaded.size > 0,
    canRestore: () => serverSells,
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
      if (!product) return { status: "failed", message: storeWords().notInStore };
      if (buying) return { status: "cancelled" };
      buying = true;
      try {
        const latest = await native.latest(ids).catch(() => null);
        const intent = await bearerPost("/api/mobile/billing/intents", {
          workspaceId: spaceId, productKey: `${selection.plan}_${selection.interval}`,
          ...(latest ? { currentTransaction: latest.signedTransaction } : {}),
        });
        const token = field(intent, "appAccountToken");
        if (intent.kind !== "response" || intent.status !== 200 || typeof token !== "string") {
          return { status: "failed", message: refusal(intent) };
        }
        let result: Awaited<ReturnType<NativeStore["purchase"]>>;
        try { result = await native.purchase(product.id, token); }
        catch {
          // Apple may still have taken the payment; if so it comes back through processUnfinished.
          return { status: "failed", message: storeWords().storeFailed };
        }
        if (result.status !== "purchased") return { status: result.status };
        const sent = await submit(result.transaction);
        // The server's refusal comes first: a held or wrong-account payment must never read as "changes at renewal".
        if (sent.kind !== "confirmed" && sent.kind !== "retry") return { status: "processing", message: paidButNot(sent.kind) };
        // Apple answers a downgrade with the subscription that is still running.
        if (result.transaction.productId !== product.id) return { status: "scheduled" };
        if (sent.kind === "confirmed") return await confirmed(spaceId, selection);
        return { status: "processing", message: storeWords().processing };
      } finally {
        buying = false;
        // The trial may just have been used.
        void loadProducts().then(billingChanged, () => {});
      }
    },

    async restore() {
      try { await native.sync(); }
      catch { return { restored: false, message: storeWords().restoreCheckFailed }; }
      const owned = (await native.entitlements()).filter(t => ids.includes(t.productId));
      if (!owned.length) return { restored: false, message: storeWords().noneFound };
      const results = await Promise.all(owned.map(submit));
      if (results.some(r => r.kind === "confirmed")) return { restored: true, message: storeWords().restored };
      for (const kind of ["other_account", "held", "test_payment", "unverified", "two_step"] as const) {
        if (results.some(r => r.kind === kind)) return { restored: false, message: paidButNot(kind) };
      }
      return { restored: false, message: storeWords().restoreNoAnswer };
    },

    async held() {
      const owned = (await native.entitlements()).flatMap(t => sellable.find(p => p.appleProductId === t.productId) ?? []);
      return owned.length ? { plan: owned[0].plan, interval: owned[0].interval } : null;
    },

    manage: () => native.manage(),

    async processUnfinished() {
      if (!ids.length) return;
      for (const t of await native.unfinished().catch(() => [])) if (ids.includes(t.productId)) await submit(t);
    },
    async onTransaction(t) { if (ids.includes(t.productId)) await submit(t); },
  };
  return store;
}

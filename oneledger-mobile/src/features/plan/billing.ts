import { getMessages } from "@/i18n";

import type { PlanSelection } from "./catalog";

// The one place in-app billing plugs in. A store provider (App Store: apple-store.ts) connects at
// start-up; until one is ready every call says so, and nothing is sold, charged or unlocked.
//
// Access is never decided here. A provider hands the store's signed transaction to the server,
// the server verifies it and updates the Space's plan, and the app re-reads that plan.

export type PurchaseResult =
  /** The server confirmed it. `endsAt` is set when the plan is on its free trial. */
  | { status: "confirmed"; trialEndsAt: string | null }
  /** Waiting for a parent or the bank. Nothing is charged until it is approved. */
  | { status: "pending" }
  | { status: "cancelled" }
  /** A move to a lower plan or another period. Apple applies it at the next renewal. */
  | { status: "scheduled" }
  /** The store took the payment, and the server has not confirmed access yet. */
  | { status: "processing"; message: string }
  | { status: "failed"; message: string };

export type StoreOffer = {
  /** The store's own localized price, e.g. "$3.99". The only price the app may show for a purchase. */
  price: string;
  /** Length of the free trial the store will give THIS person, or null for none. */
  trialDays: number | null;
};

export interface BillingProvider {
  /** True only when products loaded and the server accepts this store's purchases. */
  ready(): boolean;
  /** True when the server accepts this store's payments, even if no product loaded. Left out, it follows ready(). */
  canRestore?(): boolean;
  /** Asks the server and the store again, for when neither had answered yet. */
  refresh?(): Promise<void>;
  offer(selection: PlanSelection): StoreOffer | null;
  purchase(selection: PlanSelection, spaceId: string): Promise<PurchaseResult>;
  restore(): Promise<{ message: string; restored: boolean }>;
  /** The subscription this device's store account pays for now, whichever Space or OneLedger account it belongs to. */
  held?(): Promise<PlanSelection | null>;
  /** Opens the store's own page for changing or cancelling a subscription. */
  manage(): Promise<void>;
}

let provider: BillingProvider | null = null;
const listeners = new Set<() => void>();
let version = 0;

export function connectBillingProvider(next: BillingProvider | null): void { provider = next; billingChanged(); }
/** Providers call this when products, trial eligibility or availability change. */
export function billingChanged(): void { version++; listeners.forEach(l => l()); }
export const subscribeBilling = (l: () => void): (() => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const billingVersion = (): number => version;

/** No provider, or one that cannot sell, means no plan screens. A UI flag can never enable payment. */
export function billingAvailable(): boolean { return provider?.ready() ?? false; }

/** Whether there is a store on this device that could be asked again. */
export const canRetryStore = (): boolean => !!provider?.refresh;
export async function retryStore(): Promise<void> { await provider?.refresh?.().catch(() => {}); }

/** Restoring needs the server, not the product list, so it stays when the App Store returns nothing to buy. */
export function restoreAvailable(): boolean { return provider?.canRestore?.() ?? billingAvailable(); }

/** Null when this plan and period can't be bought here; the app then shows no price and no button. */
export function storeOffer(selection: PlanSelection): StoreOffer | null { return billingAvailable() ? provider!.offer(selection) : null; }

export async function purchasePlan(selection: PlanSelection, spaceId: string | null): Promise<PurchaseResult> {
  if (!provider || !billingAvailable()) return { status: "failed", message: getMessages().paid.store.unavailable };
  if (!spaceId) return { status: "failed", message: getMessages().paid.store.chooseSpace };
  return provider.purchase(selection, spaceId);
}

export async function restorePurchases(): Promise<{ message: string; restored: boolean }> {
  if (!provider || !restoreAvailable()) return { message: getMessages().paid.store.restoreUnavailable, restored: false };
  return provider.restore();
}

/** Never decides access: it only explains why the store's page and the Space's plan can differ. */
export async function heldSubscription(): Promise<PlanSelection | null> { return (await provider?.held?.().catch(() => null)) ?? null; }

export async function manageSubscription(): Promise<void> {
  if (!provider) throw new Error("not connected");
  await provider.manage();
}

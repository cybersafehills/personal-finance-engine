import { Platform } from "react-native";

import type { PlanSelection } from "./catalog";

// The one place in-app billing plugs in. No store provider is connected in this build, so
// every call says so: no trial starts, nothing is charged and no access changes. Connecting a
// store (StoreKit 2 / Play Billing) means implementing `BillingProvider` and calling
// `connectBillingProvider` once at start-up; nothing else in the app needs to change.
//
// Entitlement is never decided here. A provider hands Apple's signed transaction to the
// server (POST /api/mobile/billing/apple/transaction), which verifies it and updates the
// Space's plan; the app then re-reads the plan (features/plan/queries.ts).

export type TrialResult = { ok: true; endsAt: string } | { ok: false; message: string };
export type PurchaseResult =
  | { ok: true; status: "active" | "trialing"; endsAt: string | null }
  | { ok: false; cancelled: boolean; message: string };

export interface BillingProvider {
  /** True only when products loaded and the server accepts this store's purchases. */
  ready(): boolean;
  /** Starts the store purchase sheet; resolves only after the server confirmed the entitlement. */
  purchase(selection: PlanSelection): Promise<PurchaseResult>;
  /** Re-sends the store's current transactions to the server. `restored` counts the ones it applied. */
  restore(): Promise<{ restored: number }>;
  /** The store's own localized price, e.g. "$1.99". Required for the disclosure when connected. */
  priceLabel(selection: PlanSelection): string | null;
}

let provider: BillingProvider | null = null;
export function connectBillingProvider(next: BillingProvider | null): void { provider = next; }

const NOT_AVAILABLE = "Free trials aren't available yet. Nothing was started or charged.";

export async function purchasePlan(selection: PlanSelection): Promise<PurchaseResult> {
  if (!provider || !provider.ready()) return { ok: false, cancelled: false, message: "Subscriptions aren't available yet. Nothing was charged." };
  try { return await provider.purchase(selection); }
  catch { return { ok: false, cancelled: false, message: "We couldn't complete the purchase. You were not charged twice; try Restore Purchases if you were charged." }; }
}

export async function startTrial(selection: PlanSelection): Promise<TrialResult> {
  if (!provider || !provider.ready()) return { ok: false, message: NOT_AVAILABLE };
  const result = await purchasePlan(selection);
  if (!result.ok) return { ok: false, message: result.cancelled ? "" : result.message };
  // A purchase that came back as a paid plan (not a trial) must not be shown as a trial.
  if (result.status !== "trialing" || !result.endsAt) return { ok: false, message: "Your subscription is active. This plan has no free trial for your account." };
  return { ok: true, endsAt: result.endsAt };
}

export async function restorePurchases(): Promise<{ message: string }> {
  if (!provider || !provider.ready()) return { message: "Restoring purchases isn't available yet." };
  try {
    const { restored } = await provider.restore();
    return { message: restored > 0 ? "Your purchases were restored." : "We found no purchases to restore for this Apple ID." };
  } catch {
    return { message: "Couldn't restore purchases. Please try again." };
  }
}

export function storePrice(selection: PlanSelection): string | null { return provider?.priceLabel(selection) ?? null; }

/** Where the store lets someone manage or cancel (Guideline 3.1.2: tell them how). */
export function manageSubscriptionUrl(): string {
  return Platform.OS === "android" ? "https://play.google.com/store/account/subscriptions" : "https://apps.apple.com/account/subscriptions";
}

/** No provider has been configured or verified; a UI flag can never enable payment. */
export function billingAvailable(): boolean { return provider !== null && provider.ready(); }

import type { PlanSelection } from "./catalog";

// The one place in-app billing plugs in. Nothing is connected yet, so every
// call says so: no trial starts, nothing is charged and no access changes.

export type TrialResult = { ok: true; endsAt: string } | { ok: false; message: string };

export async function startTrial(selection: PlanSelection): Promise<TrialResult> {
  void selection;
  return { ok: false, message: "Free trials aren't available yet. Nothing was started or charged." };
}

export async function restorePurchases(): Promise<{ message: string }> {
  return { message: "Restoring purchases isn't available yet." };
}

/** No provider has been configured or verified; a UI flag can never enable payment. */
export function billingAvailable(): boolean { return false; }

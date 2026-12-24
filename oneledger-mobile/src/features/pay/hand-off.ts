import * as Linking from "expo-linking";

import { recordPayHandoff } from "@/api/mobile-api";

import type { PayIntent } from "./types";

// The same tap that prepares a payment opens the dialer, but only for a fresh
// draft with a verified code: a payment already handed off is never dialled again
// from here. The status screen keeps the code on show in case the phone did not
// dial it. "unrecorded": the dialer opened but that couldn't be recorded, so the next
// screen must say so, or it would look like nothing had been dialled yet.
export type HandOff = "opened" | "unrecorded" | "not_opened";
export async function handOffPayment(intent: PayIntent): Promise<HandOff> {
  const instruction = intent.instruction;
  if (!instruction?.ok || intent.state !== "draft") return "not_opened";
  let outcome: "dialer_opened" | "dialer_unsupported" = "dialer_opened";
  try {
    await Linking.openURL(instruction.telHref);
  } catch {
    outcome = "dialer_unsupported";
  }
  // Failing to record the hand-off never affects the payment itself.
  const recorded = await recordPayHandoff(intent.id, { method: "dialer", outcome }).catch(() => null);
  if (outcome !== "dialer_opened") return "not_opened";
  return recorded?.ok ? "opened" : "unrecorded";
}

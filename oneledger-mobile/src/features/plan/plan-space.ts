import type { SpaceKind } from "@/features/spaces/spaces";
import type { PlanId } from "./catalog";

/**
 * Which plans a kind of Space can buy. The server decides (pricing_intent_gate, migration
 * 20270319000000); this repeats its rule so the plan screen can say so before Subscribe.
 */
export function planFitsSpace(plan: PlanId, kind: SpaceKind): boolean {
  if (plan === "business") return kind === "organization";
  if (plan === "vip") return kind !== "organization";
  return true;
}

import type { ColorToken } from "@/theme/tokens";
import type { PlanId } from "./catalog";

/** The page tint and matching ink for each plan. */
export const PLAN_ROOM: Record<PlanId, { room: ColorToken; ink: ColorToken }> = {
  personal: { room: "planPersonalRoom", ink: "planPersonalInk" },
  vip: { room: "planVipRoom", ink: "planVipInk" },
  business: { room: "planBusinessRoom", ink: "planBusinessInk" },
};

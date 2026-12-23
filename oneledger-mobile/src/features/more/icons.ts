import type Feather from "@expo/vector-icons/Feather";

import type { MoreRoute, MoreWebPath } from "./groups";

type FeatherName = React.ComponentProps<typeof Feather>["name"];

/** One icon per More destination, so a row is recognisable at a glance. */
export const MORE_ICONS: Record<MoreRoute | MoreWebPath, FeatherName> = {
  "/categories": "tag",
  "/reports": "bar-chart-2",
  "/bills": "file-text",
  "/recurring": "repeat",
  "/statements": "file",
  "/lender-summary": "clipboard",
  "/ai-assessment": "cpu",
  "/credits": "award",
  "/insights": "trending-up",
  "/people": "users",
  "/wallets": "credit-card",
  "/goals": "target",
  "/requests": "send",
  "/referrals": "gift",
  "/support": "life-buoy",
  "/payment-activity": "activity",
  "/payment-templates": "copy",
  "/ussd": "hash",
  "/utilities": "droplet",
  "/my-banks": "credit-card",
  "/save-on": "percent",
  "/space-members": "users",
  "/accounts": "briefcase",
  "/account-sharing": "eye",
  "/guides": "help-circle",
  "/import-statement": "download",
  "/integrations": "link",
  "/integrations/developer": "code",
  "/partner-offers": "star",
};

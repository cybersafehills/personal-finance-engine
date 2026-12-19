import { getPayConfigCache } from "@/features/pay/config-cache";
import { plansVisible } from "@/features/plan/visibility";
import { config } from "@/lib/config";
import type Feather from "@expo/vector-icons/Feather";

// How the app behaves, for this person and on this phone. The things you open
// and use (accounts, Spaces, documents, connections, help) are on More
// (features/more/groups.ts). Nothing is listed in both. Pages with no native
// screen open on the web.

export type SettingsRow = {
  label: string;
  icon: React.ComponentProps<typeof Feather>["name"];
  description: string;
  showDescription?: boolean;
  /** A screen in this app. */
  route?: "/appearance" | "/growth-preferences" | "/notifications" | "/pay-button" | "/phone-numbers" | "/plan-billing" | "/privacy" | "/privacy-policy" | "/report-settings" | "/security" | "/sign-in-security" | "/sync";
  /** A page on the web, opened in the browser (the user may need to sign in). */
  webPath?: string;
  /** Shown only once plans can actually be bought. */
  needsBilling?: boolean;
  growthOnly?: boolean;
  /** Shown only where the server can verify numbers by text message. */
  needsPhoneVerification?: boolean;
};

export type SettingsGroup = { title: string; description: string; rows: SettingsRow[] };

/** This group also carries the live Automatic Tracking row, which the screen adds. */
export const THIS_PHONE = "This phone";

export const SETTINGS_GROUPS: readonly SettingsGroup[] = [
  { title: "Preferences", description: "Personalize OneLedger.", rows: [
    { label: "Appearance", icon: "sun", description: "Light, dark, or automatic.", route: "/appearance" },
    { label: "Notifications", icon: "bell", description: "Choose your alerts.", route: "/notifications" },
    { label: "Report schedule", icon: "calendar", description: "Choose when and where summaries arrive.", showDescription: true, route: "/report-settings" },
    { label: "Pay button", icon: "send", description: "Choose what holding the Pay button does.", showDescription: true, route: "/pay-button" },
    { label: "Goals & preferences", icon: "target", description: "Review your onboarding choices and measurement consent.", route: "/growth-preferences", growthOnly: true },
  ] },
  { title: THIS_PHONE, description: "What OneLedger does on this phone.", rows: [
    { label: "Device sync", icon: "smartphone", description: "What is saved on this phone and when it last synced.", showDescription: true, route: "/sync" },
  ] },
  { title: "Security & data", description: "Protect your account and what shows on screen.", rows: [
    { label: "Mobile numbers", icon: "phone", description: "Verify the numbers you pay from.", showDescription: true, route: "/phone-numbers", needsPhoneVerification: true },
    { label: "App lock", icon: "lock", description: "Require your fingerprint, face or phone passcode.", route: "/security" },
    { label: "Sign-in & security", icon: "shield", description: "Two-step verification and sessions.", showDescription: true, route: "/sign-in-security" },
    { label: "Balances & data", icon: "eye-off", description: "Hide amounts on screen. Export or delete your data.", showDescription: true, route: "/privacy" },
  ] },
  { title: "Plan", description: "Your subscription.", rows: [
    { label: "Plan & billing", icon: "file-text", description: "Your plan and what it includes.", route: "/plan-billing", needsBilling: true },
  ] },
  { title: "Legal", description: "How we handle your data, and the agreement.", rows: [
    { label: "Privacy Policy", icon: "file-text", description: "What we collect and why, and your privacy choices.", showDescription: true, route: "/privacy-policy" },
    { label: "Terms of Use", icon: "file-text", description: "The agreement for using OneLedger and its plans.", webPath: "/legal/terms" },
  ] },
];

/** Groups without the rows that don't apply to this build; empty groups are dropped. */
export function visibleSettingsGroups(): SettingsGroup[] {
  return SETTINGS_GROUPS.map((group) => ({
    ...group,
    rows: group.rows.filter((row) => (!row.growthOnly || config.growthOnboarding) && (!row.needsBilling || plansVisible()) && (!row.needsPhoneVerification || getPayConfigCache()?.phoneVerification === true)),
  })).filter((group) => group.rows.length > 0);
}

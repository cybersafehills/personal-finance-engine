import { plansVisible } from "@/features/plan/visibility";
import { config } from "@/lib/config";
import type Feather from "@expo/vector-icons/Feather";
import type { MoreFlag, MoreFlags } from "@/features/more/groups";

// Direct, mobile-sized settings groups. Browser destinations stay explicit.
// The pages that have no native screen open on the web; screens the app
// already has open natively. Rows for features that are dark by default
// (Integrations, Developer platform, account sharing) show only when the server
// says they are on for this Space.

export type SettingsRow = {
  label: string;
  icon: React.ComponentProps<typeof Feather>["name"];
  description: string;
  showDescription?: boolean;
  /** A screen in this app. */
  route?: "/growth-preferences" | "/integrations" | "/plan-billing" | "/import-statement" | "/account-sharing" | "/accounts" | "/privacy" | "/sign-in-security" | "/profile" | "/report-settings" | "/security" | "/notifications" | "/space-members" | "/pay-button" | "/appearance" | "/privacy-policy" | "/privacy-choices" | "/sync";
  /** A page on the web, opened in the browser (the user may need to sign in). */
  webPath?: string;
  /** Shown only once plans can actually be bought. */
  needsBilling?: boolean;
  growthOnly?: boolean;
  /** Shown only when the server says this feature is on (an unknown answer hides it). */
  onlyWhenOn?: MoreFlag;
};

export type SettingsGroup = { title: string; description: string; rows: SettingsRow[] };

export const SETTINGS_GROUPS: readonly SettingsGroup[] = [
  { title: "Preferences", description: "Personalize OneLedger.", rows: [
    { label: "Goals & preferences", icon: "target", description: "Review your onboarding choices and measurement consent.", route: "/growth-preferences", growthOnly: true },
    { label: "Profile & region", icon: "globe", description: "Your personal details and regional defaults.", route: "/profile" },
    { label: "Appearance", icon: "sun", description: "Light, dark, or automatic.", route: "/appearance" },
    { label: "Notifications", icon: "bell", description: "Your in-app inbox.", route: "/notifications" },
    { label: "Pay button", icon: "send", description: "Choose what holding the Pay button does.", showDescription: true, route: "/pay-button" },
  ] },
  { title: "Accounts & data", description: "Accounts and connections.", rows: [
    { label: "Financial accounts", icon: "credit-card", description: "Manage your MoMo, bank and cash accounts.", route: "/accounts" },
    { label: "Device sync", icon: "smartphone", description: "What is saved on this phone and when it last synced.", showDescription: true, route: "/sync" },
    { label: "Import a statement", icon: "download", description: "Add past transactions from a CSV file.", showDescription: true, route: "/import-statement" },
    { label: "Integrations", icon: "link", description: "Connect services and move your data.", showDescription: true, route: "/integrations", onlyWhenOn: "integrations" },
    { label: "Developer platform", icon: "code", description: "API keys, webhooks and the marketplace.", showDescription: true, webPath: "/integrations/developer", onlyWhenOn: "developer" },
  ] },
  { title: "Spaces", description: "Shared workspaces and account visibility.", rows: [
    { label: "Spaces & members", icon: "users", description: "Manage Spaces, members and roles.", route: "/space-members" },
    { label: "Account sharing", icon: "eye", description: "Choose what each Space can see.", showDescription: true, route: "/account-sharing", onlyWhenOn: "spaces" },
  ] },
  { title: "Reports & plan", description: "Summary preferences and your subscription.", rows: [
    { label: "Report schedule", icon: "calendar", description: "Choose when and where summaries arrive.", showDescription: true, route: "/report-settings" },
    { label: "Plan & billing", icon: "file-text", description: "Your plan and what it includes.", route: "/plan-billing", needsBilling: true },
  ] },
  { title: "Security & privacy", description: "Protect your account and this phone.", rows: [
    { label: "App lock", icon: "lock", description: "Require your fingerprint, face or phone passcode.", route: "/security" },
    { label: "Sign-in & security", icon: "shield", description: "Two-step verification and sessions.", showDescription: true, route: "/sign-in-security" },
    { label: "Privacy", icon: "eye", description: "Balance visibility and privacy mode.", showDescription: true, route: "/privacy" },
    { label: "Terms of Use", icon: "file-text", description: "The agreement for using OneLedger and its plans.", webPath: "/legal/terms" },
    { label: "Privacy Policy", icon: "file-text", description: "What OneLedger collects and why.", route: "/privacy-policy" },
    { label: "Privacy choices", icon: "eye", description: "Export, delete and other privacy rights.", route: "/privacy-choices" },
  ] },
];

/** Groups with the rows the server hasn't switched on removed; empty groups are dropped. */
export function visibleSettingsGroups(flags: MoreFlags | null): SettingsGroup[] {
  return SETTINGS_GROUPS.map((group) => ({
    ...group,
    rows: group.rows.filter((row) => (!row.growthOnly || config.growthOnboarding) && (!row.needsBilling || plansVisible()) && (!row.onlyWhenOn || flags?.[row.onlyWhenOn] === true)),
  })).filter((group) => group.rows.length > 0);
}

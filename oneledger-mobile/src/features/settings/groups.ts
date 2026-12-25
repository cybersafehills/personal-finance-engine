import { getPayConfigForDisplay } from "@/features/pay/config-cache";
import { plansVisible } from "@/features/plan/visibility";
import { config } from "@/lib/config";
import type Feather from "@expo/vector-icons/Feather";
import { getMessages, type Messages } from "@/i18n/messages";

// How the app behaves, for this person and on this phone. The things you open
// and use (accounts, Spaces, documents, connections, help) are on More
// (features/more/groups.ts). Nothing is listed in both. Pages with no native
// screen open on the web.

export type SettingsRow = {
  /** Its words in the catalog (account.settings.rows). */
  key: SettingsRowKey;
  label: string;
  icon: React.ComponentProps<typeof Feather>["name"];
  description: string;
  showDescription?: boolean;
  /** A screen in this app. */
  route?: "/appearance" | "/growth-preferences" | "/notifications" | "/pay-button" | "/phone-numbers" | "/plan-billing" | "/privacy" | "/privacy-policy" | "/regional-preferences" | "/report-settings" | "/security" | "/sign-in-security" | "/sync";
  /** A page on the web, opened in the browser (the user may need to sign in). */
  webPath?: string;
  /** Shown only while plans can be bought, or to someone who has one to manage or restore. */
  needsBilling?: boolean;
  growthOnly?: boolean;
  /** Shown only where the server can verify numbers by text message. */
  needsPhoneVerification?: boolean;
};

type SettingsRowKey = keyof Messages["account"]["settings"]["rows"];
type SettingsGroupKey = keyof Messages["account"]["settings"]["groups"];

export type SettingsGroup = { key: SettingsGroupKey; title: string; description: string; rows: SettingsRow[] };

/** This group also carries the live Automatic Tracking row, which the screen adds. */
export const THIS_PHONE: SettingsGroupKey = "phone";

// Words are read when the screen draws, so they follow the chosen language.
const words = () => getMessages().account.settings;
// Assigned onto the object, not spread beside the getters: the compiler turns a spread into
// a one-off copy, which would freeze the words in the language the file first loaded in.
const row = (key: SettingsRowKey, icon: SettingsRow["icon"], rest: Omit<SettingsRow, "key" | "label" | "description" | "icon">): SettingsRow => Object.assign({
  key, icon,
  get label() { return words().rows[key].label; },
  get description() { return words().rows[key].description; },
}, rest);
const group = (key: SettingsGroupKey, rows: SettingsRow[]): SettingsGroup => ({
  key, rows,
  get title() { return words().groups[key].title; },
  get description() { return words().groups[key].description; },
});

export const SETTINGS_GROUPS: readonly SettingsGroup[] = [
  group("preferences", [
    row("appearance", "sun", { route: "/appearance" }),
    row("language", "globe", { route: "/regional-preferences" }),
    row("notifications", "bell", { route: "/notifications" }),
    row("reportSchedule", "calendar", { showDescription: true, route: "/report-settings" }),
    row("payButton", "command", { showDescription: true, route: "/pay-button" }),
    row("growth", "target", { route: "/growth-preferences", growthOnly: true }),
  ]),
  group("phone", [
    row("sync", "smartphone", { showDescription: true, route: "/sync" }),
  ]),
  group("security", [
    row("mobileNumbers", "phone", { showDescription: true, route: "/phone-numbers", needsPhoneVerification: true }),
    row("appLock", "lock", { route: "/security" }),
    row("signInSecurity", "shield", { showDescription: true, route: "/sign-in-security" }),
    row("privacy", "eye-off", { showDescription: true, route: "/privacy" }),
  ]),
  group("plan", [
    row("planBilling", "file-text", { route: "/plan-billing", needsBilling: true }),
  ]),
  group("legal", [
    row("privacyPolicy", "file-text", { showDescription: true, route: "/privacy-policy" }),
    row("terms", "file-text", { webPath: "/legal/terms" }),
  ]),
];

/** Groups without the rows that don't apply to this build or person; empty groups are dropped. */
export function visibleSettingsGroups({ hasPaidPlan = false }: { hasPaidPlan?: boolean } = {}): SettingsGroup[] {
  return SETTINGS_GROUPS.map((group) => ({
    key: group.key, title: group.title, description: group.description,
    rows: group.rows.filter((row) => (!row.growthOnly || config.growthOnboarding) && (!row.needsBilling || plansVisible() || hasPaidPlan) && (!row.needsPhoneVerification || getPayConfigForDisplay()?.phoneVerification === true)),
  })).filter((group) => group.rows.length > 0);
}

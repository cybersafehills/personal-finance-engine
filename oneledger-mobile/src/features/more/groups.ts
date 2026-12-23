import { getMessages, type Messages } from "@/i18n/messages";

// The More screen's directly accessible destinations, grouped for mobile
// (web/lib/navigation.ts MORE_GROUPS). Only screens the app actually has
// are listed; a feature the server says is off is hidden, but an unknown
// answer (offline, older server) hides nothing, so nothing that worked
// before disappears.

export type MoreFlag = "fold" | "referrals" | "support" | "wallets" | "people" | "paymentRequests" | "insightsCenter" | "statements" | "insights" | "spaces" | "bills" | "recurring" | "integrations" | "developer" | "assistedPay" | "ussdDirectory" | "paySplits" | "lenderSummary" | "aiAssessment" | "credits";

export type MoreFlags = Partial<Record<MoreFlag, boolean>>;

/** A screen in this app. */
export type MoreRoute =
  | "/accounts"
  | "/account-sharing"
  | "/ai-assessment"
  | "/bills"
  | "/recurring"
  | "/categories"
  | "/credits"
  | "/goals"
  | "/guides"
  | "/import-statement"
  | "/insights"
  | "/integrations"
  | "/lender-summary"
  | "/my-banks"
  | "/partner-offers"
  | "/payment-activity"
  | "/payment-templates"
  | "/people"
  | "/referrals"
  | "/reports"
  | "/requests"
  | "/save-on"
  | "/space-members"
  | "/statements"
  | "/support"
  | "/ussd"
  | "/utilities"
  | "/wallets";

/** A page on the web, opened in the browser (the person may need to sign in). */
export type MoreWebPath = "/integrations/developer";

export type MoreLink = {
  label: string;
  /** Search metadata; displayed only when it adds useful context. */
  hint: string;
  showHint?: boolean;
  requires?: MoreFlag;
  /** Dark by default: shown only when the server says it is on (not when the answer is unknown). */
  onlyWhenOn?: boolean;
} & ({ route: MoreRoute; web?: false } | { route: MoreWebPath; web: true });

export type MoreGroup = { key: MoreGroupKey; title: string; links: MoreLink[] };
type MoreGroupKey = keyof Messages["account"]["more"]["groups"];
type MoreLinkKey = keyof Messages["account"]["more"]["links"];

// Words are read when the screen draws, so they follow the chosen language.
const words = () => getMessages().account.more;
/** A row whose label and hint are looked up each time they are read (spreading the row would freeze them). */
const link = (key: MoreLinkKey, rest: DistributiveOmit<MoreLink, "label" | "hint">): MoreLink => Object.defineProperties({ ...rest }, {
  label: { enumerable: true, get: () => words().links[key].label },
  hint: { enumerable: true, get: () => words().links[key].hint },
}) as MoreLink;
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

/** Drawn on its own, so help is there even before the server has answered. */
export const HELP_GROUP: MoreGroupKey = "help";
/** One row of its own near the top, without a heading. */
export const INVITE_GROUP: MoreGroupKey = "invite";

// More holds the things you open and use. How the app itself behaves lives in
// Settings (features/settings/groups.ts). Nothing is listed in both.
export const MORE_GROUPS: readonly MoreGroup[] = [
  {
    key: "invite", get title() { return words().groups.invite; },
    links: [link("referrals", { route: "/referrals", showHint: true, requires: "referrals", onlyWhenOn: true })],
  },
  {
    key: "money", get title() { return words().groups.money; },
    links: [
      link("wallets", { route: "/wallets", requires: "wallets", onlyWhenOn: true }),
      link("accounts", { route: "/accounts" }),
      link("categories", { route: "/categories" }),
      link("goals", { route: "/goals" }),
      link("people", { route: "/people", requires: "people", onlyWhenOn: true }),
      link("insights", { route: "/insights", requires: "insightsCenter", onlyWhenOn: true }),
      link("recurring", { route: "/recurring", requires: "recurring", onlyWhenOn: true }),
      link("bills", { route: "/bills", requires: "bills", onlyWhenOn: true }),
    ],
  },
  {
    key: "payments", get title() { return words().groups.payments; },
    links: [
      link("requests", { route: "/requests", showHint: true, requires: "paymentRequests", onlyWhenOn: true }),
      link("paymentActivity", { route: "/payment-activity", showHint: true, requires: "assistedPay", onlyWhenOn: true }),
      link("paymentTemplates", { route: "/payment-templates", requires: "assistedPay", onlyWhenOn: true }),
      link("saveOn", { route: "/save-on", showHint: true, requires: "paySplits", onlyWhenOn: true }),
      link("utilities", { route: "/utilities", showHint: true, requires: "ussdDirectory", onlyWhenOn: true }),
      link("myBanks", { route: "/my-banks", showHint: true, requires: "ussdDirectory", onlyWhenOn: true }),
      link("ussd", { route: "/ussd", showHint: true, requires: "ussdDirectory", onlyWhenOn: true }),
    ],
  },
  {
    key: "documents", get title() { return words().groups.documents; },
    links: [
      link("reports", { route: "/reports" }),
      link("statements", { route: "/statements", requires: "statements" }),
      link("lenderSummary", { route: "/lender-summary", showHint: true, requires: "lenderSummary", onlyWhenOn: true }),
      link("aiAssessment", { route: "/ai-assessment", showHint: true, requires: "aiAssessment", onlyWhenOn: true }),
      link("credits", { route: "/credits", showHint: true, requires: "credits", onlyWhenOn: true }),
      link("importStatement", { route: "/import-statement", showHint: true }),
    ],
  },
  {
    key: "spaces", get title() { return words().groups.spaces; },
    links: [
      link("spaceMembers", { route: "/space-members" }),
      link("accountSharing", { route: "/account-sharing", showHint: true, requires: "spaces", onlyWhenOn: true }),
      link("integrations", { route: "/integrations", showHint: true, requires: "integrations", onlyWhenOn: true }),
      link("developer", { route: "/integrations/developer", web: true, showHint: true, requires: "developer", onlyWhenOn: true }),
    ],
  },
  {
    key: "discover", get title() { return words().groups.discover; },
    links: [
      link("partners", { route: "/partner-offers", showHint: true }),
    ],
  },
  {
    key: "help", get title() { return words().groups.help; },
    links: [
      link("guides", { route: "/guides" }),
      link("support", { route: "/support", requires: "support", onlyWhenOn: true }),
    ],
  },
];

/** Groups with switched-off features removed; empty groups are dropped. An explicit `false` hides; dark-by-default features need an explicit `true`. */
export function visibleGroups(flags: MoreFlags | null): MoreGroup[] {
  return MORE_GROUPS.map((group) => ({
    key: group.key,
    title: group.title,
    links: group.links.filter((l) => {
      if (!l.requires) return true;
      return l.onlyWhenOn ? flags?.[l.requires] === true : flags?.[l.requires] !== false;
    }),
  })).filter((group) => group.links.length > 0);
}

/** Reads the feature flags out of GET /api/mobile/config; null when the answer is unusable. */
export function parseMoreFlags(status: number, body: unknown): MoreFlags | null {
  if (status !== 200 || typeof body !== "object" || body === null) return null;
  const b = body as Record<string, unknown>;
  if (b.ok !== true || typeof b.config !== "object" || b.config === null) return null;
  const c = b.config as Record<string, unknown>;
  const flags: MoreFlags = {};
  for (const key of ["fold", "referrals", "support", "wallets", "people", "paymentRequests", "insightsCenter", "statements", "insights", "spaces", "bills", "recurring", "integrations", "developer", "assistedPay", "ussdDirectory", "paySplits", "lenderSummary", "aiAssessment", "credits"] as const) {
    if (typeof c[key] === "boolean") flags[key] = c[key];
  }
  return flags;
}

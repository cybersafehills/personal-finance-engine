// The More screen's directly accessible destinations, grouped for mobile
// (web/lib/navigation.ts MORE_GROUPS). Only screens the app actually has
// are listed; a feature the server says is off is hidden, but an unknown
// answer (offline, older server) hides nothing, so nothing that worked
// before disappears.

import { getMessages } from "@/i18n";

export type MoreFlag = "fold" | "referrals" | "support" | "wallets" | "people" | "paymentRequests" | "insightsCenter" | "statements" | "insights" | "spaces" | "bills" | "integrations" | "developer" | "assistedPay" | "ussdDirectory" | "paySplits" | "lenderSummary" | "aiAssessment" | "credits";

export type MoreFlags = Partial<Record<MoreFlag, boolean>>;

/** A screen in this app. */
export type MoreRoute =
  | "/accounts"
  | "/account-sharing"
  | "/ai-assessment"
  | "/bills"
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

export type MoreGroup = { title: string; links: MoreLink[] };

/** Drawn on its own, so help is there even before the server has answered. */
export const HELP_TITLE = "Help";
/** One row of its own near the top, without a heading. */
export const INVITE_TITLE = "Invite";

// More holds the things you open and use. How the app itself behaves lives in
// Settings (features/settings/groups.ts). Nothing is listed in both.
export const MORE_GROUPS: readonly MoreGroup[] = [
  {
    title: INVITE_TITLE,
    links: [{ route: "/referrals", label: "Invite friends", hint: "Share OneLedger with someone you know.", showHint: true, requires: "referrals", onlyWhenOn: true }],
  },
  {
    title: "Money",
    links: [
      { route: "/wallets", label: "Wallets", hint: "Your balances, and how sure we are about each one.", requires: "wallets", onlyWhenOn: true },
      { route: "/accounts", label: "Financial accounts", hint: "Add or manage your MoMo, bank and cash accounts." },
      { route: "/categories", label: "Categories", hint: "See where your money has gone." },
      { route: "/goals", label: "Goals", hint: "See how your savings goals are going." },
      { route: "/people", label: "People & merchants", hint: "Who you pay and who pays you.", requires: "people", onlyWhenOn: true },
      { route: "/insights", label: "Insights", hint: "Where your money went this month.", requires: "insightsCenter", onlyWhenOn: true },
      { route: "/bills", label: "Bills", hint: "Invoices and receipts in this Space.", requires: "bills", onlyWhenOn: true },
    ],
  },
  {
    title: "Payments",
    links: [
      { route: "/requests", label: "Payment requests", hint: "Ask someone to pay you with a link.", showHint: true, requires: "paymentRequests", onlyWhenOn: true },
      { route: "/payment-activity", label: "Payment activity", hint: "Prepared payments and their status.", showHint: true, requires: "assistedPay", onlyWhenOn: true },
      { route: "/payment-templates", label: "Payment templates", hint: "Saved payments you can reuse.", requires: "assistedPay", onlyWhenOn: true },
      { route: "/save-on", label: "Save On", hint: "Find lower-cost ways to send.", showHint: true, requires: "paySplits", onlyWhenOn: true },
      { route: "/my-banks", label: "My Banks", hint: "Open your bank's USSD menu from one place.", showHint: true, requires: "ussdDirectory", onlyWhenOn: true },
      { route: "/ussd", label: "USSD directory", hint: "Browse Mobile Money, banking and service codes.", showHint: true, requires: "ussdDirectory", onlyWhenOn: true },
    ],
  },
  {
    title: "Documents",
    links: [
      { route: "/reports", label: "Reports", hint: "Your daily financial reports." },
      { route: "/statements", label: "Statements", hint: "Generated statements to view or download.", requires: "statements" },
      { route: "/lender-summary", label: "Lender summary", hint: "A PDF of your income and spending for a loan or rental application.", showHint: true, requires: "lenderSummary", onlyWhenOn: true },
      { route: "/ai-assessment", label: "Assess my finances", hint: "An AI-written look at your last 30 days of recorded transactions.", showHint: true, requires: "aiAssessment", onlyWhenOn: true },
      { route: "/credits", label: "Credits", hint: "Your OneLedger Credits for statements, reports and AI assessments.", showHint: true, requires: "credits", onlyWhenOn: true },
      { route: "/import-statement", label: "Import a statement", hint: "Add past transactions from a CSV file.", showHint: true },
    ],
  },
  {
    title: "Spaces & connections",
    links: [
      { route: "/space-members", label: "Spaces & members", hint: "Manage Spaces, members and roles." },
      { route: "/account-sharing", label: "Account sharing", hint: "Choose what each Space can see.", showHint: true, requires: "spaces", onlyWhenOn: true },
      { route: "/integrations", label: "Integrations", hint: "Connect services and move your data.", showHint: true, requires: "integrations", onlyWhenOn: true },
      { route: "/integrations/developer", web: true, label: "Developer platform", hint: "API keys, webhooks and the marketplace.", showHint: true, requires: "developer", onlyWhenOn: true },
    ],
  },
  {
    title: "Discover",
    links: [
      { route: "/partner-offers", label: "Offers & Partners", hint: "Explore clearly labelled partner benefits", showHint: true },
    ],
  },
  {
    title: HELP_TITLE,
    links: [
      { route: "/guides", label: "Guides & help", hint: "Short tutorials, onboarding and tours." },
      { route: "/support", label: "Help & support", hint: "Ask us anything about OneLedger and follow your requests.", requires: "support", onlyWhenOn: true },
    ],
  },
];

/** A link's words in the person's language, where the catalog has them (credits work only so far). */
function translated(link: MoreLink): MoreLink {
  const words = (getMessages().paid.more as Record<string, { label: string; hint: string } | undefined>)[link.route];
  return words ? { ...link, ...words } : link;
}

/** Groups with switched-off features removed; empty groups are dropped. An explicit `false` hides; dark-by-default features need an explicit `true`. */
export function visibleGroups(flags: MoreFlags | null): MoreGroup[] {
  return MORE_GROUPS.map((group) => ({
    title: group.title,
    links: group.links.filter((l) => {
      if (!l.requires) return true;
      return l.onlyWhenOn ? flags?.[l.requires] === true : flags?.[l.requires] !== false;
    }).map(translated),
  })).filter((group) => group.links.length > 0);
}

/** Reads the feature flags out of GET /api/mobile/config; null when the answer is unusable. */
export function parseMoreFlags(status: number, body: unknown): MoreFlags | null {
  if (status !== 200 || typeof body !== "object" || body === null) return null;
  const b = body as Record<string, unknown>;
  if (b.ok !== true || typeof b.config !== "object" || b.config === null) return null;
  const c = b.config as Record<string, unknown>;
  const flags: MoreFlags = {};
  for (const key of ["fold", "referrals", "support", "wallets", "people", "paymentRequests", "insightsCenter", "statements", "insights", "spaces", "bills", "integrations", "developer", "assistedPay", "ussdDirectory", "paySplits", "lenderSummary", "aiAssessment", "credits"] as const) {
    if (typeof c[key] === "boolean") flags[key] = c[key];
  }
  return flags;
}

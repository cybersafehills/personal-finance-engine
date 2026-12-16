// The More screen's directly accessible destinations, grouped for mobile
// (web/lib/navigation.ts MORE_GROUPS). Only screens the app actually has
// are listed; a feature the server says is off is hidden, but an unknown
// answer (offline, older server) hides nothing, so nothing that worked
// before disappears.

export type MoreFlag = "fold" | "referrals" | "support" | "wallets" | "people" | "paymentRequests" | "insightsCenter" | "statements" | "insights" | "spaces" | "bills" | "integrations" | "developer" | "assistedPay" | "ussdDirectory" | "paySplits";

export type MoreFlags = Partial<Record<MoreFlag, boolean>>;

export type MoreRoute =
  | "/categories"
  | "/reports"
  | "/bills"
  | "/statements"
  | "/insights"
  | "/people"
  | "/wallets"
  | "/goals"
  | "/requests"
  | "/payment-activity"
  | "/payment-templates"
  | "/ussd"
  | "/my-banks"
  | "/save-on"
  | "/space-members"
  | "/notifications"
  | "/security"
  | "/settings"
  | "/referrals"
  | "/support";

export type MoreLink = {
  route: MoreRoute;
  label: string;
  /** Search metadata; displayed only when it adds useful context. */
  hint: string;
  showHint?: boolean;
  requires?: MoreFlag;
  /** Dark by default: shown only when the server says it is on (not when the answer is unknown). */
  onlyWhenOn?: boolean;
};

export type MoreGroup = { title: string; links: MoreLink[] };

export const MORE_GROUPS: readonly MoreGroup[] = [
  {
    title: "Money",
    links: [
      { route: "/wallets", label: "Wallets", hint: "Your balances, and how sure we are about each one.", requires: "wallets", onlyWhenOn: true },
      { route: "/categories", label: "Categories", hint: "See where your money has gone." },
      { route: "/goals", label: "Goals", hint: "See how your savings goals are going." },
      { route: "/people", label: "People & merchants", hint: "Who you pay and who pays you.", requires: "people", onlyWhenOn: true },
      { route: "/insights", label: "Insights", hint: "Where your money went this month.", requires: "insightsCenter", onlyWhenOn: true },
      { route: "/bills", label: "Bills", hint: "Invoices and receipts in this Space.", requires: "bills", onlyWhenOn: true },
    ],
  },
  {
    title: "Documents",
    links: [
      { route: "/reports", label: "Reports", hint: "Your daily financial reports." },
      { route: "/statements", label: "Statements", hint: "Generated statements to view or download.", requires: "statements" },
    ],
  },
  {
    title: "Payments",
    links: [
      { route: "/referrals", label: "Invite friends", hint: "Your invitations and referral history.", requires: "referrals", onlyWhenOn: true },
      { route: "/requests", label: "Payment requests", hint: "Ask someone to pay you with a link.", showHint: true, requires: "paymentRequests", onlyWhenOn: true },
      { route: "/payment-activity", label: "Payment activity", hint: "Prepared payments and their status.", showHint: true, requires: "assistedPay", onlyWhenOn: true },
      { route: "/payment-templates", label: "Payment templates", hint: "Saved payments you can reuse.", requires: "assistedPay", onlyWhenOn: true },
      { route: "/save-on", label: "Save On", hint: "Find lower-cost ways to send.", showHint: true, requires: "paySplits", onlyWhenOn: true },
      { route: "/my-banks", label: "My Banks", hint: "Open your bank's USSD menu from one place.", showHint: true, requires: "ussdDirectory", onlyWhenOn: true },
      { route: "/ussd", label: "USSD directory", hint: "Browse Mobile Money, banking and service codes.", showHint: true, requires: "ussdDirectory", onlyWhenOn: true },
    ],
  },
  {
    title: "Account",
    links: [
      { route: "/support", label: "Help & support", hint: "Ask us anything about OneLedger and follow your requests.", requires: "support", onlyWhenOn: true },
      { route: "/settings", label: "Settings", hint: "Profile, accounts, Spaces, security and plan." },
    ],
  },
];

/** Groups with switched-off features removed; empty groups are dropped. An explicit `false` hides; dark-by-default features need an explicit `true`. */
export function visibleGroups(flags: MoreFlags | null): MoreGroup[] {
  return MORE_GROUPS.map((group) => ({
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
  for (const key of ["fold", "referrals", "support", "wallets", "people", "paymentRequests", "insightsCenter", "statements", "insights", "spaces", "bills", "integrations", "developer", "assistedPay", "ussdDirectory", "paySplits"] as const) {
    if (typeof c[key] === "boolean") flags[key] = c[key];
  }
  return flags;
}

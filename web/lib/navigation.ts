// Single source of truth for the application-shell navigation, re-cut
// around the financial lifecycle (assessment section 6.2 / master prompt
// section 19). Both the header nav, the phone bottom bar, and the grouped
// "More" panel derive from here so mobile and desktop can never drift
// into two competing definitions.
//
// The primary nav is a FIXED journey - Home, Transactions, Inbox, Plan,
// More - not a user-orderable list. (The earlier per-user `nav_order` preference
// and its "Arrange navigation" screen are retired; the ui_preferences
// column stays in place, unused, to be dropped in a later deliberate
// migration.) Pay stays an elevated action, rendered specially, not a
// permanent peer route.

import { type ExperienceMode, isSurfaceVisible, type SurfaceKey } from "./experience-mode.ts";

export type PrimaryNavKey = "home" | "activity" | "inbox" | "plan";

export type PrimaryNavItem = {
  key: PrimaryNavKey;
  href: string;
  label: string;
  /** Surface gate; `null` = always visible (the core journey). */
  surface: SurfaceKey | null;
};

// Home is permanently first. "Transactions" is the customer-facing label
// for the transaction ledger - existing /transactions deep links stay
// valid (assessment section 43). The `activity` key / `activity` surface
// are unchanged internal identifiers. "Plan" is the mental model over
// budgets + goals + recurring commitments (they keep their own routes
// under /budgets).
export const PRIMARY_NAV: readonly PrimaryNavItem[] = [
  { key: "home", href: "/", label: "Home", surface: null },
  { key: "activity", href: "/transactions", label: "Transactions", surface: "activity" },
  { key: "inbox", href: "/inbox", label: "Inbox", surface: "inbox" },
  { key: "plan", href: "/budgets", label: "Plan", surface: "plan" },
] as const;

// The phone bottom bar: Home, Transactions, the elevated Pay action dead
// centre (rendered by AppShell only when Pay is enabled), Plan, More.
// Inbox is reached from the header icon at phone width (the 5 slots are
// spoken for). Fixed roles - never driven by a preference.
export const PHONE_BAR_KEYS: readonly Exclude<PrimaryNavKey, "home" | "inbox">[] =
  ["activity", "plan"] as const;

// The grouped "More" panel - customer language, not data-model terms
// (assessment section 16 / master prompt section 19). Each item may carry
// a SurfaceKey; AppShell/MoreSheet hides an item whose surface the active
// experience mode does not grant, and additionally honours the Pay /
// integrations feature flags.
// Icon identity per item - resolved to an SVG component in MoreSheet
// (MORE_ICONS), the same key->component indirection AppShell uses for the
// primary nav, so this file stays free of component imports.
export type MoreIconKey =
  | "categories"
  | "reports"
  | "sources"
  | "bills"
  | "members"
  | "settings"
  | "notifications"
  | "integrations"
  | "developer"
  | "ussd"
  | "recipients"
  | "templates"
  | "requests"
  | "people"
  | "wallets"
  | "insights"
  | "goals"
  | "forecast"
  | "fees"
  | "saveOn"
  | "guides"
  | "recurring"
  | "invite"
  | "credits"
  | "help";

export type MoreItem = {
  href: string;
  label: string;
  icon: MoreIconKey;
  surface: SurfaceKey | null;
  /** Extra gate beyond the experience mode (see isMoreItemVisible). */
  requires?: MoreRequirement;
  /** Extra words the More search matches besides the label; not displayed. */
  hint: string;
};

export type MoreRequirement =
  | "integrations"
  | "pay"
  | "assistedPay"
  | "scanToPay"
  | "paymentRequests"
  | "counterparties"
  | "wallets"
  | "insights"
  | "forecast"
  | "feeCalculator"
  | "paySplits"
  | "recurring"
  | "statements"
  | "bills"
  | "ussdDirectory"
  | "paymentTemplates"
  | "referrals"
  | "credits"
  | "support";

/** What is switched on for this person in this Space (lib/more-gates.ts). */
export type MoreGates = {
  experienceMode: ExperienceMode;
  businessSurfacesEnabled: boolean;
} & Record<`${MoreRequirement}Enabled`, boolean>;

export function isMoreItemVisible(
  item: { surface: SurfaceKey | null; requires?: MoreRequirement },
  gates: MoreGates,
): boolean {
  if (
    item.surface !== null &&
    !isSurfaceVisible(gates.experienceMode, item.surface, {
      businessEnabled: gates.businessSurfacesEnabled,
    })
  ) {
    return false;
  }
  return !item.requires || gates[`${item.requires}Enabled`];
}

/** The More panel's groups for these gates, narrowed by the search box. */
export function filterMoreGroups(query: string, gates: MoreGates): MoreGroup[] {
  const term = query.trim().toLowerCase();
  return MORE_GROUPS
    .map((group) => ({
      title: group.title,
      items: group.items.filter((item) =>
        isMoreItemVisible(item, gates) &&
        (!term || `${item.label} ${item.hint}`.toLowerCase().includes(term))
      ),
    }))
    .filter((group) => group.items.length > 0);
}

export type MoreGroup = { title: string; items: readonly MoreItem[] };

// Consolidated (assessment section 16 / master prompt section 19):
//  - Security / Privacy / Appearance are not peers here; they live inside
//    the Settings console (/settings) and are reached from there.
//  - "Payment activity" is opened from the Pay launcher, not listed as a
//    destination here; "Reconciliation" is a shortcut on that activity
//    page, not a standalone More entry.
export const MORE_GROUPS: readonly MoreGroup[] = [
  {
    title: "Manage money",
    items: [
      // Each wallet's own balance (BALANCE_PROVENANCE); absent when off.
      { href: "/wallets", hint: "balance accounts how sure", label: "Wallets", icon: "wallets", surface: null, requires: "wallets" },
      { href: "/categories", hint: "where your money has gone spending rules", label: "Categories", icon: "categories", surface: "categories" },
      { href: "/reports", hint: "daily financial summaries statements", label: "Reports", icon: "reports", surface: "reports" },
      { href: "/settings/sources", hint: "accounts banks mobile money import", label: "Connected sources", icon: "sources", surface: "sources" },
      { href: "/settings/accounts", hint: "wallets add account cash archive", label: "Accounts", icon: "wallets", surface: null },
      { href: "/settings/sources/import", hint: "upload csv statement file bank wallet", label: "Import a statement", icon: "integrations", surface: "sources" },
      { href: "/reports/statements", hint: "monthly statement pdf csv download", label: "Statements", icon: "reports", surface: "reports", requires: "statements" },
      { href: "/bills", hint: "invoices receipts expenses", label: "Bills", icon: "bills", surface: "bills", requires: "bills" },
      // Rent, fees, subscriptions and salary declared to come round again
      // (RECURRING_PAYMENTS_ENABLED + allowlist). Every Space kind, so no surface.
      {
        href: "/recurring",
        hint: "rent fees subscriptions salary reminders repeat",
        label: "Recurring payments",
        icon: "recurring",
        surface: null,
        requires: "recurring",
      },
      // People & merchants (OneLedger 3.0): gated by COUNTERPARTIES_ENABLED
      // (+ allowlist) only, so it is absent - not merely disabled - when off.
      { href: "/people", hint: "who you pay and who pays you contacts", label: "People and merchants", icon: "people", surface: null, requires: "counterparties" },
    ],
  },
  {
    title: "Plan & understand",
    items: [
      { href: "/budgets/goals", hint: "savings goals progress", label: "Goals", icon: "goals", surface: "plan" },
      { href: "/insights", hint: "where your money went this month income spending", label: "Insights", icon: "insights", surface: null, requires: "insights" },
      {
        href: "/inbox/forecast", hint: "money outlook future",
        label: "Cash-flow forecast",
        icon: "forecast",
        surface: null,
        requires: "forecast",
      },
    ],
  },
  {
    title: "This Space",
    items: [
      { href: "/settings/workspace", hint: "spaces household invite roles", label: "Space & members", icon: "members", surface: "members" },
    ],
  },
  {
    title: "Account",
    items: [
      { href: "/settings", hint: "profile accounts security plan privacy", label: "Settings", icon: "settings", surface: null },
      { href: "/settings/notifications", hint: "alerts email push", label: "Notifications", icon: "notifications", surface: null },
      { href: "/settings/referrals", hint: "invite friends referral code share", label: "Invite friends", icon: "invite", surface: null, requires: "referrals" },
      { href: "/settings/credits", hint: "credits balance bonus expiry", label: "Credits", icon: "credits", surface: null, requires: "credits" },
    ],
  },
  {
    title: "Advanced",
    items: [
      {
        href: "/integrations", hint: "import export connect phone",
        label: "Integrations",
        icon: "integrations",
        surface: "integrations",
        requires: "integrations",
      },
      {
        href: "/integrations/developer", hint: "api keys webhooks",
        label: "Developer platform",
        icon: "developer",
        surface: "developer",
        requires: "integrations",
      },
    ],
  },
  {
    title: "Pay & Services",
    items: [
      { href: "/pay/ussd", hint: "mobile money banking service codes", label: "USSD directory", icon: "ussd", surface: "pay", requires: "ussdDirectory" },
      {
        href: "/pay/recipients", hint: "saved payees people you pay",
        label: "Trusted recipients",
        icon: "recipients",
        surface: "pay",
        requires: "assistedPay",
      },
      {
        href: "/pay/templates", hint: "saved payments you can reuse",
        label: "Payment templates",
        icon: "templates",
        surface: "pay",
        requires: "paymentTemplates",
      },
      // Non-custodial "ask someone to pay you" links (OneLedger 3.0). Gated by
      // PAYMENT_REQUESTS_ENABLED (+ allowlist) only - independent of the
      // outbound Pay & Services flags.
      {
        href: "/pay/requests", hint: "ask someone to pay you with a link",
        label: "Payment requests",
        icon: "requests",
        surface: "pay",
        requires: "paymentRequests",
      },
      // Transfer fee estimate (OneLedger 3.0). Gated by FEE_CALCULATOR_ENABLED
      // (+ allowlist) and the Pay & Services gate.
      {
        href: "/pay/fees", hint: "transfer cost calculator",
        label: "Estimate a fee",
        icon: "fees",
        surface: "pay",
        requires: "feeCalculator",
      },
      // Save On: cheaper ways to send (a payment in parts). Gated by PAY_SPLITS_ENABLED
      // (+ the assisted-pay gate); absent, not disabled, when off.
      {
        href: "/pay/splits", hint: "lower-cost ways to send",
        label: "Save On",
        icon: "saveOn",
        surface: "pay",
        requires: "paySplits",
      },
    ],
  },
  {
    title: "Here to help",
    items: [
      {
        href: "/guides",
        label: "Guides & help",
        icon: "guides",
        surface: null,
        hint: "tutorial onboarding tour how to",
      },
      { href: "/settings/support", hint: "support contact question problem", label: "Help & support", icon: "help", surface: null, requires: "support" },
    ],
  },
] as const;

// Routes that mark the "More" nav item as the active destination. `/inbox`
// is NOT here - it is a primary destination now.
export const MORE_MENU_PREFIXES = [
  "/integrations",
  "/categories",
  "/reports",
  "/bills",
  "/recurring",
  "/people",
  "/wallets",
  "/insights",
  "/settings",
  "/pay",
  "/guides",
] as const;

// Retained only as the literal still written into the vestigial
// ui_preferences.nav_order column by the get-started / appearance upserts
// (which preserve-or-default every column they don't own). Nothing reads
// it any more.
export const LEGACY_DEFAULT_NAV_ORDER: readonly string[] = [
  "transactions",
  "categories",
  "budgets",
  "settings",
] as const;

// The web's task guides. Same groups and topics as the mobile app
// (oneledger-mobile/src/features/guides/definitions.ts), written for what the
// web pages actually show: the phone walks a highlight across its screens, the
// web lists the steps with a link to each page. A guide carries the same gate
// as the page it opens, so a switched-off feature has no guide.

import type { SurfaceKey } from "../experience-mode.ts";
import {
  isMoreItemVisible,
  type MoreGates,
  type MoreRequirement,
} from "../navigation.ts";

export const GUIDE_GROUPS = [
  "Start here",
  "Track & understand",
  "Plan your money",
  "Pay & request",
  "Records & preferences",
] as const;
export type GuideGroup = (typeof GUIDE_GROUPS)[number];

export type GuideStep = {
  title: string;
  body: string;
  link?: { href: string; label: string };
};

export type Guide = {
  id: string;
  group: GuideGroup;
  title: string;
  description: string;
  surface: SurfaceKey | null;
  requires?: MoreRequirement;
  steps: readonly GuideStep[];
};

const to = (href: string, label: string) => ({ link: { href, label } });
const OPEN_PAY =
  "Press Pay in the top bar, or in the middle of the bottom bar on a phone.";

export const GUIDES: readonly Guide[] = [
  {
    id: "orientation",
    group: "Start here",
    title: "Your first look",
    description: "Home, activity and where to find your tools",
    surface: null,
    steps: [
      { title: "Your money at a glance", body: "Home shows your balance and recent transactions. The eye on the balance hides the amount.", ...to("/", "Open Home") },
      { title: "Every transaction lives here", body: "Transactions lists your recorded activity, with a search box for names, references and categories.", ...to("/transactions", "Open Transactions") },
      { title: "Everything else is in More", body: "Open More from the navigation to reach your other tools, search them, and come back to these guides." },
    ],
  },
  {
    id: "wallets",
    group: "Start here",
    title: "Check a wallet balance",
    description: "Find your accounts and check balance freshness",
    surface: null,
    requires: "wallets",
    steps: [
      { title: "A place for each balance", body: "Wallets shows each account’s own balance, how sure OneLedger is about it, and how it stays up to date.", ...to("/wallets", "Open Wallets") },
      { title: "Look inside one", body: "Open a wallet to see this month’s totals and its activity." },
    ],
  },
  {
    id: "add",
    group: "Start here",
    title: "Record cash or missing activity",
    description: "Add a transaction yourself",
    surface: "activity",
    steps: [
      { title: "Cash counts, too", body: "Add transaction records cash or anything OneLedger missed. Recording it does not send money.", ...to("/transactions/new", "Add a transaction") },
      { title: "Choose the account and amount", body: "Pick the account and type, enter the amount and date, then save. A transaction must belong to an account." },
    ],
  },
  {
    id: "recording",
    group: "Start here",
    title: "Record automatically",
    description: "Connect a phone that sends your transaction messages",
    surface: "sources",
    steps: [
      { title: "Let your phone help", body: "Connections lists the phones that send your transaction messages to OneLedger, and is where you set one up.", ...to("/integrations/connections", "Open Connections") },
      { title: "Check that it arrives", body: "After setting up, make a note of your next provider message and look for it in Transactions.", ...to("/transactions", "Open Transactions") },
    ],
  },
  {
    id: "transaction",
    group: "Track & understand",
    title: "Find a transaction",
    description: "Open activity, search and filter",
    surface: "activity",
    steps: [
      { title: "Search", body: "Search by name, reference or category.", ...to("/transactions", "Open Transactions") },
      { title: "Narrow the list", body: "Use Filters to narrow by account and other details. Clear them to see the whole list again." },
    ],
  },
  {
    id: "details",
    group: "Track & understand",
    title: "Understand a transaction",
    description: "Open a record and check its category",
    surface: "activity",
    steps: [
      { title: "There is more behind each row", body: "Open a transaction to see its amount, fee, type and where it came from.", ...to("/transactions", "Open Transactions") },
      { title: "Check the category", body: "Make sure the category matches what happened. Categories feed your spending summaries and budgets." },
    ],
  },
  {
    id: "inbox",
    group: "Track & understand",
    title: "Know what needs attention",
    description: "Find reviews and decide on them",
    surface: "inbox",
    steps: [
      { title: "One place for decisions", body: "Inbox gathers what needs a decision or has a problem, with the most urgent first.", ...to("/inbox", "Open Inbox") },
      { title: "Review before deciding", body: "Open an item and check it before you act. An empty Inbox means nothing is waiting." },
    ],
  },
  {
    id: "spending",
    group: "Track & understand",
    title: "Understand your spending",
    description: "Read cash flow and spending by category",
    surface: null,
    steps: [
      { title: "Money in and money out", body: "The cash flow page compares what you received and spent, month by month.", ...to("/cash-flow", "Open cash flow") },
      { title: "Where it went", body: "Home also shows this month’s spending by category once there is activity to show.", ...to("/", "Open Home") },
    ],
  },
  {
    id: "people",
    group: "Track & understand",
    title: "Find a person or merchant",
    description: "See the activity linked to someone",
    surface: null,
    requires: "counterparties",
    steps: [
      { title: "Who you pay and who pays you", body: "People and merchants groups your transactions. Search by name or filter by type.", ...to("/people", "Open People and merchants") },
      { title: "Open one", body: "Choose a name to see the transactions linked to it." },
    ],
  },
  {
    id: "insights",
    group: "Track & understand",
    title: "Explore money patterns",
    description: "Read money in, money out and the net",
    surface: null,
    requires: "insights",
    steps: [
      { title: "This month at a glance", body: "Insights shows money in, money out and the difference, separately for each currency.", ...to("/insights", "Open Insights") },
      { title: "Look behind a figure", body: "Where a figure has a View link, it opens the transactions behind it." },
    ],
  },
  {
    id: "plan",
    group: "Plan your money",
    title: "Make a simple plan",
    description: "Create a budget and read its progress",
    surface: "plan",
    steps: [
      { title: "Your budgets", body: "Plan holds your 50/15/5/30 budgets. Create one when you are ready.", ...to("/budgets", "Open Plan") },
      { title: "See how much room is left", body: "Open a budget to compare spending with the plan. Home shows a budget forecast too." },
    ],
  },
  {
    id: "goals",
    group: "Plan your money",
    title: "Follow a savings goal",
    description: "Find your goals and their progress",
    surface: "plan",
    steps: [
      { title: "Goals", body: "Keep track of an emergency fund, investing, a planned purchase or paying off a debt.", ...to("/budgets/goals", "Open Goals") },
      { title: "Add one", body: "Create a goal, then open it to follow its progress." },
    ],
  },
  {
    id: "categories",
    group: "Plan your money",
    title: "Explore a spending category",
    description: "Find categories and related activity",
    surface: "categories",
    steps: [
      { title: "Where your money has gone", body: "Categories totals your spending across all time.", ...to("/categories", "Open Categories") },
      { title: "Let rules do the sorting", body: "Category rules can label matching transactions for you.", ...to("/categories/rules", "Open category rules") },
    ],
  },
  {
    id: "bills",
    group: "Plan your money",
    title: "Keep an invoice or receipt",
    description: "Upload a document and find it again",
    surface: "bills",
    requires: "bills",
    steps: [
      { title: "Bills & Expenses", body: "Upload an invoice or receipt. The original file is kept as evidence and each step is recorded.", ...to("/bills", "Open Bills") },
      { title: "Open a document", body: "Choose a document to read its details. What you can do depends on your access." },
    ],
  },
  {
    id: "pay",
    group: "Pay & request",
    title: "Find the Pay tools",
    description: "Open Pay and see what it can prepare",
    surface: "pay",
    requires: "pay",
    steps: [
      { title: "Open Pay", body: OPEN_PAY },
      { title: "Choose what you are paying", body: "Pick a person, merchant, bill or service. OneLedger prepares the details; you confirm with your provider. Never share your PIN." },
    ],
  },
  {
    id: "scan",
    group: "Pay & request",
    title: "Understand Scan to pay",
    description: "Find Scan and learn what happens next",
    surface: "pay",
    requires: "scanToPay",
    steps: [
      { title: "Open Pay, then Scan", body: OPEN_PAY },
      { title: "Check what was read", body: "Scan reads a supported QR code with your camera. Review the details before doing anything; a scan alone pays nothing." },
    ],
  },
  {
    id: "requests",
    group: "Pay & request",
    title: "Request a payment",
    description: "Make a request and check its status",
    surface: "pay",
    requires: "paymentRequests",
    steps: [
      { title: "Ask with a link or QR code", body: "Create a request, then share it. OneLedger does not collect or verify the payment.", ...to("/pay/requests", "Open Payment requests") },
      { title: "Follow it up", body: "Open a request to see its status." },
    ],
  },
  {
    id: "activity",
    group: "Pay & request",
    title: "Check a prepared payment",
    description: "Find a payment and read its status",
    surface: "pay",
    requires: "assistedPay",
    steps: [
      { title: "Payment activity", body: "Payments you prepared are listed with their status.", ...to("/pay/activity", "Open Payment activity") },
      { title: "Prepared is not completed", body: "A prepared payment is not proof that your provider completed it. Check the provider’s message." },
    ],
  },
  {
    id: "templates",
    group: "Pay & request",
    title: "Reuse payment details",
    description: "Find saved payment templates",
    surface: "pay",
    requires: "paymentTemplates",
    steps: [
      { title: "Templates", body: "Payments you saved as templates are kept here.", ...to("/pay/templates", "Open Payment templates") },
      { title: "Check before confirming", body: "Review every detail again when you reuse one." },
    ],
  },
  {
    id: "ussd",
    group: "Pay & request",
    title: "Find a service code",
    description: "Browse the USSD directory",
    surface: "pay",
    requires: "ussdDirectory",
    steps: [
      { title: "Mobile Money, banking and services", body: "Search the directory for a service and read its instructions.", ...to("/pay/ussd", "Open the USSD directory") },
    ],
  },
  {
    id: "documents",
    group: "Records & preferences",
    title: "Read daily reports",
    description: "Find and open your daily summaries",
    surface: "reports",
    steps: [
      { title: "Daily reports", body: "Reports lists your daily financial summaries. A new account may have none yet.", ...to("/reports", "Open Reports") },
      { title: "Open one", body: "Choose a report to read that day’s figures." },
    ],
  },
  {
    id: "statements",
    group: "Records & preferences",
    title: "Make an activity statement",
    description: "Generate a record for a period",
    surface: "reports",
    requires: "statements",
    steps: [
      { title: "Generate a statement", body: "Choose the accounts and dates. These are OneLedger records, not official statements from your provider.", ...to("/reports/statements", "Open Statements") },
      { title: "Check coverage first", body: "Read the coverage notes before you rely on or share a statement." },
    ],
  },
  {
    id: "profile",
    group: "Records & preferences",
    title: "Manage your profile",
    description: "Your avatar, details and regional preferences",
    surface: null,
    steps: [
      { title: "Make it yours", body: "Choose initials, a sticker or a photo for your account, and save it.", ...to("/settings/profile", "Open Profile") },
      { title: "Your details and region", body: "Your name, country, currency and timezone are on the same page." },
    ],
  },
  {
    id: "security",
    group: "Records & preferences",
    title: "Protect your sign-in",
    description: "Password, two-step verification and sessions",
    surface: null,
    steps: [
      { title: "Sign-in & security", body: "Change your password and turn on two-step verification.", ...to("/settings/security", "Open Sign-in & security") },
      { title: "Sign out elsewhere", body: "If you signed in somewhere you no longer trust, end your other sessions from the same page." },
    ],
  },
  {
    id: "spaces",
    group: "Records & preferences",
    title: "Keep your Spaces clear",
    description: "Understand Personal and shared Spaces",
    surface: null,
    steps: [
      { title: "Personal and shared", body: "Personal is yours alone. A shared Space is for collaborating, and joining one does not share your accounts by itself.", ...to("/settings/workspace", "Open Spaces") },
      { title: "Check who belongs", body: "In a shared Space, the same page lists members and invites." },
    ],
  },
];

export function visibleGuides(gates: MoreGates): Guide[] {
  return GUIDES.filter((guide) => isMoreItemVisible(guide, gates));
}

export function searchGuides(guides: readonly Guide[], query: string): Guide[] {
  const term = query.trim().toLowerCase();
  return guides.filter((guide) =>
    !term ||
    `${guide.title} ${guide.description} ${guide.group}`.toLowerCase().includes(term)
  );
}

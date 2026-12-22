import { getMessages, type Messages } from "@/i18n/messages";

import type { GuideId } from "./model";

export const GUIDE_REVISION = 3;
export type GuideStep = {
  id: string;
  anchor: string;
  route?: string;
  section: string;
  sectionTitle: string;
  title: string;
  body: string;
  action: string;
  follow?: boolean;
  /** If an entry is hidden, never navigate to the feature behind it. */
  entry?: boolean;
};
export const GUIDE_GROUPS = ["Start here", "Track & understand", "Plan your money", "Pay & request", "Records & preferences"] as const;
export type GuideGroup = typeof GUIDE_GROUPS[number];
export type GuideDefinition = {
  group: GuideGroup;
  id: GuideId;
  title: string;
  description: string;
  icon: "compass" | "radio" | "list" | "inbox" | "target" | "file-text" | "send" | "users";
  missing: string;
  steps: GuideStep[];
  /** An animated tutorial on its own page (./tutorial) instead of pointers over the app. */
  page?: string;
};
/** One id per step of the Automatic Tracking tutorial, in the order of its words and pictures. */
export const RECORDING_STEPS = ["message", "added", "circle", "first", "second", "third", "proof"] as const;
export const tutorialRoute = (id: GuideId) => `/tutorial/${id}`;
type StepInput = Omit<GuideStep, "section" | "sectionTitle" | "action"> & { action?: string };
function section(id: string, title: string, steps: StepInput[]): GuideStep[] {
  return steps.map(step => ({ ...step, section: id, sectionTitle: title, action: step.action ?? getMessages().insights.guides.provider.next }));
}
function tool(id: string, words: Messages["insights"]["guides"]["tools"]["people"], route: string, pageAnchor: string): GuideStep[] {
  return section(id, words.title, [
    { id: `${id}-entry`, anchor: `tool-${route}`, route: "/more", title: words.findTitle, body: words.findBody, action: words.open, entry: true },
    { id: `${id}-page`, anchor: pageAnchor, route, title: words.title, body: words.body },
  ]);
}
/** Built in the chosen language at call time; ids, anchors and routes never change. */
export function guideDefinitions(ios: boolean): GuideDefinition[] {
  const w = getMessages().insights.guides;
  const text = (id: Exclude<keyof typeof w.steps, "orientation-search" | "add-entry">) => {
    const step: { title: string; body: string; bodyIos?: string; action?: string } = w.steps[id];
    return { title: step.title, body: ios && step.bodyIos ? step.bodyIos : step.body, ...(step.action ? { action: step.action } : {}) };
  };
  const home = section("home", w.sections.home, [
    { id: "home-wallet", anchor: "overview", route: "/", ...text("home-wallet") },
    { id: "home-add", anchor: "add-transaction", route: "/", ...text("home-add") },
    { id: "home-cash-flow", anchor: "home-cash-flow", route: "/", ...text("home-cash-flow") },
    { id: "home-recent", anchor: "home-recent", route: "/", ...text("home-recent") },
    { id: "home-spending", anchor: "home-spending", route: "/", ...text("home-spending") },
    { id: "home-trends", anchor: "home-trends", route: "/", ...text("home-trends") },
  ]);
  const wallets = section("wallets", w.sections.wallets, [
    { id: "wallets-entry", anchor: "home-wallets-manage", route: "/", ...text("wallets-entry") },
    { id: "wallets-page", anchor: "page-wallets", route: "/wallets", ...text("wallets-page") },
  ]);
  const transaction = section("transaction", w.sections.transaction, [
    { id: "transactions-entry", anchor: "nav-transactions", route: "/", ...text("transactions-entry") },
    { id: "transactions-search", anchor: "transactions-search", route: "/transactions", ...text("transactions-search") },
    { id: "transactions-filters", anchor: "transactions-filters", route: "/transactions", ...text("transactions-filters") },
    { id: "transaction-open", anchor: "first-transaction", route: "/transactions", ...text("transaction-open"), follow: true },
    { id: "transaction-category", anchor: "transaction-category", ...text("transaction-category") },
  ]);
  const inbox = section("inbox", w.sections.inbox, [
    { id: "review-entry", anchor: "review-queue", route: "/transactions", ...text("review-entry") },
    { id: "review-page", anchor: "page-inbox", route: "/inbox", ...text("review-page") },
  ]);
  const plan = section("plan", w.sections.plan, [
    { id: "plan-entry", anchor: "nav-plan", route: "/", ...text("plan-entry") },
    { id: "plan-page", anchor: "page-plan", route: "/plan", ...text("plan-page") },
    { id: "plan-progress", anchor: "budget-progress", route: "/plan", ...text("plan-progress") },
  ]);
  const documents = section("documents", w.sections.documents, [
    { id: "reports-entry", anchor: "reports-entry", route: "/more", ...text("reports-entry"), entry: true },
    { id: "reports-page", anchor: "page-reports", route: "/reports", ...text("reports-page") },
    { id: "statements-entry", anchor: "statements-entry", route: "/more", ...text("statements-entry"), entry: true },
    { id: "statements-page", anchor: "page-statements", route: "/statements", ...text("statements-page") },
  ]);
  const pay = section("pay", w.sections.pay, [
    { id: "pay-entry", anchor: "pay-launcher", route: "/", ...text("pay-entry"), entry: true },
    { id: "pay-page", anchor: "pay-overview", route: "/pay-sheet", ...text("pay-page") },
    { id: "pay-scan", anchor: "pay-scan", route: "/pay-sheet", ...text("pay-scan") },
    { id: "pay-request", anchor: "pay-request", route: "/pay-sheet", ...text("pay-request") },
    { id: "pay-services", anchor: "pay-services", route: "/pay-sheet", ...text("pay-services") },
  ]);
  // Same step ids on both phones, so a saved place always means the same moment.
  const recordingWords = getMessages().tutorials.recording[ios ? "ios" : "android"];
  const recording = section("recording", w.sections.recording, RECORDING_STEPS.map((id, i) => ({
    id: `recording-${id}`, anchor: "tutorial", route: tutorialRoute("recording"), title: recordingWords[i].title, body: recordingWords[i].detail,
  })));
  const spaces = section("spaces", w.sections.spaces, [
    { id: "spaces-entry", anchor: "space-switcher", route: "/", ...text("spaces-entry") },
    { id: "spaces-settings", anchor: "tool-/space-members", route: "/more", ...text("spaces-settings") },
    { id: "spaces-page", anchor: "spaces-page", route: "/space-members", ...text("spaces-page") },
  ]);
  const settings = section("settings", w.sections.settings, [
    { id: "settings-entry", anchor: "tool-/settings", route: "/more", ...text("settings-entry"), entry: true },
    { id: "settings-page", anchor: "page-settings", route: "/settings", ...text("settings-page") },
    { id: "profile-entry", anchor: "setting-profile", route: "/settings", ...text("profile-entry") },
    { id: "profile-page", anchor: "profile-page", route: "/profile", ...text("profile-page") },
    { id: "appearance-entry", anchor: "setting-appearance", route: "/settings", ...text("appearance-entry") },
    { id: "appearance-page", anchor: "page-appearance", route: "/appearance", ...text("appearance-page") },
    { id: "security-entry", anchor: "setting-security", route: "/settings", ...text("security-entry") },
    { id: "security-page", anchor: "page-app-lock", route: "/security", ...text("security-page") },
    { id: "accounts-entry", anchor: "tool-/accounts", route: "/more", ...text("accounts-entry") },
  ]);
  const short = (id: GuideId, title: string, group: GuideGroup, description: string, icon: GuideDefinition["icon"], steps: GuideStep[], page?: string): GuideDefinition => ({
    id, title, group, description, icon, steps, ...(page ? { page } : {}),
    missing: w.missing,
  });
  return [
    short("orientation", w.list.orientation.title, "Start here", w.list.orientation.description, "compass", [home[0], transaction[0], { ...transaction[1], id: "orientation-search", body: w.steps["orientation-search"].body }]),
    short("wallets", w.list.wallets.title, "Start here", w.list.wallets.description, "compass", wallets),
    short("add", w.list.add.title, "Start here", w.list.add.description, "list", section("add", w.sections.add, [
      { ...home[1], id: "add-entry", action: w.steps["add-entry"].action },
      { id: "add-page", anchor: "page-add-a-transaction", route: "/add-transaction", ...text("add-page") },
    ])),
    short("recording", w.list.recording.title, "Start here", ios ? w.list.recording.descriptionIos : w.list.recording.description, "radio", recording, tutorialRoute("recording")),
    short("transaction", w.list.transaction.title, "Track & understand", w.list.transaction.description, "list", transaction.slice(0, 3)),
    short("details", w.list.details.title, "Track & understand", w.list.details.description, "list", transaction.slice(3)),
    short("inbox", w.list.inbox.title, "Track & understand", w.list.inbox.description, "inbox", inbox),
    short("spending", w.list.spending.title, "Track & understand", w.list.spending.description, "target", [home[2], home[4], home[5]]),
    short("people", w.list.people.title, "Track & understand", w.list.people.description, "users", tool("people", w.tools.people, "/people", "page-people-and-merchants")),
    short("insights", w.list.insights.title, "Track & understand", w.list.insights.description, "target", tool("insights", w.tools.insights, "/insights", "page-insights")),
    short("plan", w.list.plan.title, "Plan your money", w.list.plan.description, "target", plan),
    short("goals", w.list.goals.title, "Plan your money", w.list.goals.description, "target", tool("goals", w.tools.goals, "/goals", "page-goals")),
    short("categories", w.list.categories.title, "Plan your money", w.list.categories.description, "list", tool("categories", w.tools.categories, "/categories", "page-categories")),
    short("bills", w.list.bills.title, "Plan your money", w.list.bills.description, "file-text", tool("bills", w.tools.bills, "/bills", "page-bills")),
    short("pay", w.list.pay.title, "Pay & request", w.list.pay.description, "send", [pay[0], pay[1], pay[4]]),
    short("scan", w.list.scan.title, "Pay & request", w.list.scan.description, "send", [pay[0], pay[2]]),
    short("requests", w.list.requests.title, "Pay & request", w.list.requests.description, "send", tool("requests", w.tools.requests, "/requests", "page-payment-requests")),
    short("activity", w.list.activity.title, "Pay & request", w.list.activity.description, "send", tool("payment-activity", w.tools.activity, "/payment-activity", "page-payment-activity")),
    short("templates", w.list.templates.title, "Pay & request", w.list.templates.description, "send", tool("payment-templates", w.tools.templates, "/payment-templates", "page-payment-templates")),
    short("ussd", w.list.ussd.title, "Pay & request", w.list.ussd.description, "send", tool("ussd", w.tools.ussd, "/ussd", "ussd-page")),
    short("documents", w.list.documents.title, "Records & preferences", w.list.documents.description, "file-text", documents.slice(0, 2)),
    short("statements", w.list.statements.title, "Records & preferences", w.list.statements.description, "file-text", documents.slice(2)),
    short("profile", w.list.profile.title, "Records & preferences", w.list.profile.description, "users", settings.slice(2, 4)),
    short("appearance", w.list.appearance.title, "Records & preferences", w.list.appearance.description, "compass", settings.slice(4, 6)),
    short("security", w.list.security.title, "Records & preferences", w.list.security.description, "compass", settings.slice(6, 8)),
    short("spaces", w.list.spaces.title, "Records & preferences", w.list.spaces.description, "users", spaces),
  ];
}
export function stepMatchesPath(step: GuideStep, path: string) {
  return step.route ? path === step.route : /^\/transaction\/[^/]+$/.test(path);
}
export function sectionProgress(steps: GuideStep[], index: number) {
  const ids = [...new Set(steps.map(step => step.section))];
  const current = steps[index];
  const local = steps.filter(step => step.section === current.section);
  return { title: current.sectionTitle, index: ids.indexOf(current.section) + 1, total: ids.length, step: local.findIndex(step => step.id === current.id) + 1, steps: local.length };
}
/** Missing entry points skip their guarded pages; dynamic detail steps need a real row. */
export function nextStepIndex(steps: GuideStep[], index: number, skip: "item" | "section" = "item") {
  let next = index + 1;
  if (skip === "section" || steps[index].entry) {
    while (next < steps.length && steps[next].section === steps[index].section) next++;
  }
  while (next < steps.length && !steps[next].route) next++;
  return next;
}
export function guideStepIndex(definition: GuideDefinition, progress: { revision?: number; stepId?: string; step: number; status: string } | undefined, replay: boolean) {
  if (replay || progress?.status !== "paused" || progress.revision !== GUIDE_REVISION) return 0;
  const stable = definition.steps.findIndex(step => step.id === progress.stepId);
  return stable >= 0 ? stable : 0;
}
/** What is kept for a guide shown up to this step. */
export const progressFor = (steps: GuideStep[], index: number, status: "paused" | "completed") => ({ status, step: index, revision: GUIDE_REVISION, stepId: steps[index].id });

import fs from "node:fs";
import path from "node:path";

import { guideDefinitions } from "@/features/guides/definitions";
import { NATIVE_ACTIONS, SIMPLE } from "@/features/native-actions/routes";
import { activationTasks } from "../../../web/shared/growth-profile";

// Many links are plain strings the type checker can't follow. Every one must open a real
// screen: "Record your first transaction" once pointed at /record, which only existed in a plan.

const SRC = path.join(__dirname, "..");
const files = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const full = path.join(dir, entry.name);
  if (entry.isDirectory()) return entry.name === "__tests__" || entry.name === "test" ? [] : files(full);
  return /\.tsx?$/.test(entry.name) ? [full] : [];
});

const APP = path.join(SRC, "app");
/** "/wallet/[id]" for app/(app)/wallet/[id].tsx: groups and index files leave no trace in a route. */
const screens = files(APP)
  .map((file) => path.relative(APP, file).replace(/\.tsx?$/, "").split(path.sep))
  .filter((parts) => !parts.at(-1)!.startsWith("_") && !parts.at(-1)!.startsWith("+"))
  .map((parts) => `/${parts.filter((part) => !/^\(.*\)$/.test(part) && part !== "index").join("/")}`);
const patterns = screens.map((screen) => new RegExp(`^${screen.replace(/\[[^\]]+\]/g, "[^/]+")}$`));

const clean = (route: string) => route.split(/[?#]/)[0].replace(/\/\([^)]*\)/g, "").replace(/(.)\/$/, "$1") || "/";
const exists = (route: string) => patterns.some((pattern) => pattern.test(clean(route)));

it("knows a real screen from a missing one", () => {
  expect(exists("/add-transaction?entry=income")).toBe(true);
  expect(exists("/wallet/123")).toBe(true);
  expect(exists("/")).toBe(true);
  expect(exists("/record")).toBe(false);
});

/** Screens nobody can get to are work that quietly rots. These were once left without a way in. */
it.each(["/recipients", "/express-favorites"])("%s is opened from somewhere in the app", (route) => {
  const opens = new RegExp(`router\\.(?:push|navigate|replace)\\(["'\`]${route}["'\`]\\)`);
  expect(files(SRC).filter((file) => opens.test(fs.readFileSync(file, "utf8")))).not.toEqual([]);
});

it("sends every next step to a screen", () => {
  const answers = { goals: ["spend_intentionally", "save_more"], challenges: ["stay_in_budget"] };
  const routes = [0, 1].flatMap((wallets) => activationTasks(answers, { wallets, transactions: 0, budgets: 0, goals: 0 })).map((task) => task.route);
  expect(routes).toContain("/add-transaction");
  expect(routes.filter((route) => !exists(route))).toEqual([]);
});

it("sends every shortcut, simple link and guide step to a screen", () => {
  const guides = [true, false].flatMap((ios) => guideDefinitions(ios).flatMap((guide) => guide.steps.map((step) => step.route)));
  const routes = [...Object.values(NATIVE_ACTIONS), ...SIMPLE, ...guides].filter((route): route is string => !!route);
  expect(routes.filter((route) => !exists(route))).toEqual([]);
});

it("has a screen behind every link written in the app", () => {
  const LINK = /(?:router\.(?:push|replace|navigate|dismissTo)\(\s*|\bpathname:\s*|\bhref[=:]\s*\{?\s*|\broute[=:]\s*\{?\s*|\bto=\{?\s*)(["'`])(\/[^"'`]*)\1/g;
  // Opened in the browser, on the website.
  const WEB = new Set(["/integrations/developer"]);
  const missing: string[] = [];
  let found = 0;
  for (const file of files(SRC)) {
    for (const [, , route] of fs.readFileSync(file, "utf8").matchAll(LINK)) {
      found++;
      // `/wallet/${id}` is one path segment.
      if (!WEB.has(route) && !exists(route.replace(/\$\{[^}]*\}/g, "x"))) missing.push(`${path.relative(SRC, file)}: ${route}`);
    }
  }
  expect(found).toBeGreaterThan(100);
  expect(missing).toEqual([]);
});

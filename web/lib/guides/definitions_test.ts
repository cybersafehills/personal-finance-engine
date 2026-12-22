import { assert, assertEquals } from "jsr:@std/assert@1";
import { GUIDE_GROUPS, GUIDES, searchGuides, visibleGuides } from "./definitions.ts";
import { filterMoreGroups, type MoreGates, MORE_GROUPS } from "../navigation.ts";

const OFF: MoreGates = {
  experienceMode: "personal",
  businessSurfacesEnabled: false,
  integrationsEnabled: false,
  payEnabled: false,
  assistedPayEnabled: false,
  scanToPayEnabled: false,
  paymentRequestsEnabled: false,
  counterpartiesEnabled: false,
  walletsEnabled: false,
  insightsEnabled: false,
  forecastEnabled: false,
  feeCalculatorEnabled: false,
  paySplitsEnabled: false,
  statementsEnabled: false,
  referralsEnabled: false,
  creditsEnabled: false,
  supportEnabled: false,
  recurringEnabled: false,
  billsEnabled: false,
  ussdDirectoryEnabled: false,
  paymentTemplatesEnabled: false,
};

Deno.test("guides: unique ids, known groups, plain steps", () => {
  assertEquals(new Set(GUIDES.map((g) => g.id)).size, GUIDES.length);
  for (const guide of GUIDES) {
    assert(GUIDE_GROUPS.includes(guide.group), guide.id);
    assert(guide.steps.length > 0, guide.id);
    for (const step of guide.steps) {
      assert(step.title && step.body, guide.id);
      if (step.link) assert(step.link.href.startsWith("/"), guide.id);
    }
  }
});

Deno.test("guides: a switched-off feature has no guide", () => {
  const ids = visibleGuides(OFF).map((g) => g.id);
  for (const id of ["wallets", "people", "insights", "pay", "scan", "requests", "activity", "templates", "ussd", "statements", "bills"]) {
    assert(!ids.includes(id), id);
  }
  assert(ids.includes("orientation"));
  const on = visibleGuides({ ...OFF, paymentRequestsEnabled: true });
  assert(on.some((g) => g.id === "requests"));
});

Deno.test("guides: search covers title, description and group", () => {
  assertEquals(searchGuides(GUIDES, "  SAVINGS ").map((g) => g.id), ["goals"]);
  assert(searchGuides(GUIDES, "pay & request").length > 3);
  assertEquals(searchGuides(GUIDES, "zzzz"), []);
});

Deno.test("More search: matches label and hidden words, only among visible tools", () => {
  const labels = (q: string, gates = OFF) =>
    filterMoreGroups(q, gates).flatMap((g) => g.items.map((i) => i.label));
  assertEquals(labels("tutorial"), ["Guides & help"]);
  assert(labels("receipts").length === 0, "Bills is hidden in a personal Space");
  assert(labels("ask someone").length === 0);
  assertEquals(labels("ask someone", { ...OFF, payEnabled: true, paymentRequestsEnabled: true }), ["Payment requests"]);
  assert(labels("").includes("Settings"));
  assertEquals(labels("zzzz"), []);
});

Deno.test("More: every item has search words", () => {
  for (const group of MORE_GROUPS) {
    for (const item of group.items) assert(item.hint, item.label);
  }
});

import { assertEquals } from "jsr:@std/assert@1";
import {
  discoveryEligible,
  nextDiscoveryRecord,
  parseAppExperience,
  PAY_PROMPT,
  payPromptEligible,
  resolveExperience,
  startDestination,
} from "../../shared/app-experience.ts";

const on = { featureEnabled: true, payAvailable: true };

Deno.test("parseAppExperience: only the two values, never a route", () => {
  assertEquals(parseAppExperience("express"), "express");
  assertEquals(parseAppExperience("/pay"), null);
  assertEquals(parseAppExperience(undefined), null);
});

Deno.test("resolveExperience: Classic by default; device beats account; safe fallback", () => {
  assertEquals(resolveExperience({ account: null, ...on }).effective, "classic");
  assertEquals(resolveExperience({ account: "express", ...on }).effective, "express");
  assertEquals(resolveExperience({ account: "express", device: "classic", ...on }).effective, "classic");
  assertEquals(resolveExperience({ account: "express", featureEnabled: false, payAvailable: true }).fallbackReason, "feature_off");
  assertEquals(resolveExperience({ account: "express", featureEnabled: true, payAvailable: false }).effective, "classic");
});

Deno.test("startDestination: explicit navigation, resume and non-Home paths win", () => {
  const ctx = { ready: true, explicitTarget: null, freshLaunch: true, currentPath: "/", homePath: "/" };
  assertEquals(startDestination("express", ctx, "/pay"), "/pay");
  assertEquals(startDestination("express", { ...ctx, explicitTarget: "/budgets" }, "/pay"), null);
  assertEquals(startDestination("express", { ...ctx, freshLaunch: false }, "/pay"), null);
  assertEquals(startDestination("express", { ...ctx, ready: false }, "/pay"), null);
  assertEquals(startDestination("classic", ctx, "/pay"), null);
});

Deno.test("discovery: once, one reminder after Maybe later, never after dismissal", () => {
  const now = Date.parse("2027-01-10T00:00:00Z");
  const ctx = { featureEnabled: true, payAvailable: true, alreadyChosen: false, busy: false, now };
  assertEquals(discoveryEligible("announcement", null, ctx), true);
  const shown = nextDiscoveryRecord(null, "presented", "2027-01-01T00:00:00Z");
  assertEquals(discoveryEligible("announcement", shown, ctx), false);
  const deferred = nextDiscoveryRecord(shown, "deferred", "2027-01-01T00:00:00Z");
  assertEquals(discoveryEligible("settings", deferred, ctx), true);
  assertEquals(discoveryEligible("settings", { ...deferred, updatedAt: "2027-01-09T00:00:00Z" }, ctx), false);
  const dismissed = nextDiscoveryRecord(deferred, "dismissed", "2027-01-02T00:00:00Z");
  assertEquals(discoveryEligible("settings", dismissed, ctx), false);
  assertEquals(discoveryEligible("announcement", null, { ...ctx, busy: true }), false);
});

Deno.test("pay suggestion: weekly, within one month of the first showing, at most five times", () => {
  const day = 24 * 60 * 60 * 1000;
  const t0 = Date.parse("2027-01-01T09:00:00Z");
  const iso = (t: number) => new Date(t).toISOString();
  const ctx = (now: number) => ({ featureEnabled: true, payAvailable: true, alreadyChosen: false, now });

  assertEquals(payPromptEligible(null, ctx(t0)), true);
  const shown = nextDiscoveryRecord(null, "presented", iso(t0), PAY_PROMPT.version);
  assertEquals(shown.firstShownAt, iso(t0));
  const closed = nextDiscoveryRecord(shown, "deferred", iso(t0 + 60_000), PAY_PROMPT.version);
  assertEquals(closed.firstShownAt, iso(t0), "closing keeps the start of the month");
  assertEquals(payPromptEligible(closed, ctx(t0 + 3 * day)), false, "not again within a week");
  assertEquals(payPromptEligible(closed, ctx(t0 + 8 * day)), true, "again after a week");
  assertEquals(payPromptEligible(closed, ctx(t0 + 31 * day)), false, "never after the first month");
  assertEquals(payPromptEligible({ ...closed, shownCount: 5 }, ctx(t0 + 8 * day)), false, "capped");
});

Deno.test("pay suggestion: No thanks and Try it end it; choosers and a disabled feature never see it", () => {
  const t0 = Date.parse("2027-01-01T09:00:00Z");
  const later = t0 + 10 * 24 * 60 * 60 * 1000;
  const shown = nextDiscoveryRecord(null, "presented", new Date(t0).toISOString(), PAY_PROMPT.version);
  const on = { featureEnabled: true, payAvailable: true, alreadyChosen: false, now: later };
  for (const answer of ["dismissed", "completed"] as const) {
    const r = nextDiscoveryRecord(shown, answer, new Date(t0).toISOString(), PAY_PROMPT.version);
    assertEquals(payPromptEligible(r, on), false);
    // A later "presented" from another device never reopens it.
    const again = nextDiscoveryRecord(r, "presented", new Date(later).toISOString(), PAY_PROMPT.version);
    assertEquals(again.state, answer);
  }
  assertEquals(payPromptEligible(null, { ...on, alreadyChosen: true }), false);
  assertEquals(payPromptEligible(null, { ...on, featureEnabled: false }), false);
  assertEquals(payPromptEligible(null, { ...on, payAvailable: false }), false);
});

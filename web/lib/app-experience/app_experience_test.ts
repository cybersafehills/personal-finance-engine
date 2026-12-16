import { assertEquals } from "jsr:@std/assert@1";
import {
  discoveryEligible,
  nextDiscoveryRecord,
  parseAppExperience,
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

import {
  APP_EXPERIENCE_DISCOVERY,
  discoveryEligible,
  nextDiscoveryRecord,
  parseAppExperience,
  parseDeviceSetting,
  resolveExperience,
  startDestination,
  type DiscoveryRecord,
} from "../../../../../web/shared/app-experience";

const on = { featureEnabled: true, payAvailable: true };

describe("parseAppExperience", () => {
  it("accepts only the two experiences, never a route or anything else", () => {
    expect(parseAppExperience("classic")).toBe("classic");
    expect(parseAppExperience("express")).toBe("express");
    for (const bad of ["/admin", "Express", "", null, undefined, 1, {}, ["express"]]) expect(parseAppExperience(bad)).toBeNull();
    expect(parseDeviceSetting("weird")).toBe("account");
  });
});

describe("resolveExperience", () => {
  it("keeps existing people on Classic when nothing was chosen", () => {
    expect(resolveExperience({ account: null, ...on })).toEqual({ selected: "classic", source: "default", effective: "classic", fallbackReason: null });
  });
  it("uses the account choice, and a device override over it", () => {
    expect(resolveExperience({ account: "express", ...on }).effective).toBe("express");
    expect(resolveExperience({ account: "express", device: "classic", ...on })).toMatchObject({ selected: "classic", source: "device", effective: "classic" });
    expect(resolveExperience({ account: "classic", device: "express", ...on })).toMatchObject({ selected: "express", source: "device", effective: "express" });
    expect(resolveExperience({ account: "express", device: "account", ...on })).toMatchObject({ source: "account", effective: "express" });
  });
  it("falls back to Classic for an invalid value, the feature off or Pay unavailable", () => {
    expect(resolveExperience({ account: "/wallets", ...on }).effective).toBe("classic");
    expect(resolveExperience({ account: "express", featureEnabled: false, payAvailable: true })).toMatchObject({ selected: "express", effective: "classic", fallbackReason: "feature_off" });
    expect(resolveExperience({ account: "express", featureEnabled: true, payAvailable: false })).toMatchObject({ effective: "classic", fallbackReason: "pay_unavailable" });
  });
});

describe("startDestination (routing precedence)", () => {
  const ctx = { ready: true, explicitTarget: null, freshLaunch: true, currentPath: "/", homePath: "/" };
  it("opens Pay on an ordinary fresh Express launch, and stays on Home for Classic", () => {
    expect(startDestination("express", ctx, "/pay")).toBe("/pay");
    expect(startDestination("classic", ctx, "/pay")).toBeNull();
  });
  it("never runs before security/setup, over an explicit link, on resume, or off Home", () => {
    expect(startDestination("express", { ...ctx, ready: false }, "/pay")).toBeNull();
    expect(startDestination("express", { ...ctx, explicitTarget: "/wallets" }, "/pay")).toBeNull();
    expect(startDestination("express", { ...ctx, freshLaunch: false }, "/pay")).toBeNull();
    expect(startDestination("express", { ...ctx, currentPath: "/transaction/1" }, "/pay")).toBeNull();
  });
});

describe("discovery policy", () => {
  const base = { featureEnabled: true, payAvailable: true, alreadyChosen: false, busy: false, now: Date.parse("2027-01-10T00:00:00Z") };
  const rec = (state: DiscoveryRecord["state"], daysAgo: number, shownCount = 1, version = 1): DiscoveryRecord => ({
    state,
    version,
    shownCount,
    updatedAt: new Date(base.now - daysAgo * 86400000).toISOString(),
  });

  it("shows the announcement once, to someone who has seen nothing", () => {
    expect(discoveryEligible("announcement", null, base)).toBe(true);
    expect(discoveryEligible("announcement", rec("presented", 0), base)).toBe(false);
    expect(discoveryEligible("announcement", rec("deferred", 30), base)).toBe(false);
  });
  it("reminds once in Settings after Maybe later, not before the wait", () => {
    expect(discoveryEligible("settings", rec("deferred", 1), base)).toBe(false);
    expect(discoveryEligible("settings", rec("deferred", 4), base)).toBe(true);
    expect(discoveryEligible("settings", rec("deferred", 4, APP_EXPERIENCE_DISCOVERY.maxShows), base)).toBe(false);
  });
  it("never again after dismissal or completion", () => {
    expect(discoveryEligible("settings", rec("dismissed", 99), base)).toBe(false);
    expect(discoveryEligible("announcement", rec("completed", 99), base)).toBe(false);
  });
  it("nothing while off, unavailable, already configured or busy", () => {
    for (const k of ["featureEnabled", "payAvailable"] as const) expect(discoveryEligible("announcement", null, { ...base, [k]: false })).toBe(false);
    expect(discoveryEligible("announcement", null, { ...base, alreadyChosen: true })).toBe(false);
    expect(discoveryEligible("announcement", null, { ...base, busy: true })).toBe(false);
  });
  it("an older version's answer does not silence a new announcement", () => {
    expect(discoveryEligible("announcement", rec("dismissed", 1), base, { version: 2, remindAfterMs: 0, maxShows: 2 })).toBe(true);
  });
  it("records: counts shows, never downgrades a final answer", () => {
    const shown = nextDiscoveryRecord(null, "presented", "2027-01-01T00:00:00Z");
    expect(shown).toMatchObject({ state: "presented", shownCount: 1 });
    const dismissed = nextDiscoveryRecord(shown, "dismissed", "2027-01-02T00:00:00Z");
    expect(nextDiscoveryRecord(dismissed, "presented", "2027-01-03T00:00:00Z")).toMatchObject({ state: "dismissed", shownCount: 2 });
  });
});

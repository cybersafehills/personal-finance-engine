import { MORE_GROUPS, parseMoreFlags, visibleGroups } from "../groups";

const labels = (flags: Parameters<typeof visibleGroups>[0]) =>
  visibleGroups(flags).flatMap((g) => g.links.map((l) => l.label));

describe("visibleGroups", () => {
  it("shows everything when the server's answer is unknown", () => {
    expect(labels(null)).toContain("Statements");
  });

  it("hides only features the server says are off", () => {
    expect(labels({ statements: false, insightsCenter: true })).not.toContain("Statements");
    expect(labels({ statements: false, insightsCenter: true })).toContain("Insights");
    expect(labels({})).toContain("Statements");
  });

  it("drops a group that ends up empty", () => {
    const titles = visibleGroups({ statements: false }).map((g) => g.title);
    expect(titles).toContain("Documents");
    const all = visibleGroups({ statements: false, insights: false }).flatMap((g) => g.links);
    expect(all.every((l) => l.requires !== "statements")).toBe(true);
  });

  it("lists each destination once", () => {
    const routes = MORE_GROUPS.flatMap((g) => g.links.map((l) => l.route));
    expect(new Set(routes).size).toBe(routes.length);
  });
});

describe("OneLedger 3 tools (dark by default)", () => {
  it.each([
    ["Wallets", "wallets"],
    ["People & merchants", "people"],
    ["Payment requests", "paymentRequests"],
    ["Insights", "insightsCenter"],
  ] as const)("%s shows only on an explicit true", (label, flag) => {
    expect(labels(null)).not.toContain(label);
    expect(labels({})).not.toContain(label);
    expect(labels({ [flag]: false })).not.toContain(label);
    expect(labels({ [flag]: true })).toContain(label);
  });
});

describe("Bills (dark by default)", () => {
  it("shows only on an explicit true", () => {
    expect(labels(null)).not.toContain("Bills");
    expect(labels({})).not.toContain("Bills");
    expect(labels({ bills: false })).not.toContain("Bills");
    expect(labels({ bills: true })).toContain("Bills");
  });
});

describe("parseMoreFlags", () => {
  it("keeps only boolean flags", () => {
    expect(parseMoreFlags(200, { ok: true, config: { statements: false, insights: "yes", spaces: true } })).toEqual({
      statements: false,
      spaces: true,
    });
  });

  it("returns null for anything unusable", () => {
    expect(parseMoreFlags(404, { ok: false })).toBeNull();
    expect(parseMoreFlags(200, null)).toBeNull();
    expect(parseMoreFlags(200, { ok: true })).toBeNull();
  });
});

describe("Pay & Services rows", () => {
  it("shows Payment activity, templates and the USSD directory only where the server has them on", () => {
    for (const label of ["Payment activity", "Payment templates", "Paid Utilities", "My Banks", "USSD directory"]) {
      expect(labels(null)).not.toContain(label);
      expect(labels({ assistedPay: false, ussdDirectory: false })).not.toContain(label);
    }
    expect(labels({ assistedPay: true, ussdDirectory: true })).toEqual(
      expect.arrayContaining(["Payment activity", "Payment templates", "Paid Utilities", "My Banks", "USSD directory"]),
    );
    expect(labels({ assistedPay: true })).not.toContain("USSD directory");
  });

  it("reads the two flags from the config", () => {
    expect(parseMoreFlags(200, { ok: true, config: { assistedPay: true, ussdDirectory: false } })).toEqual({ assistedPay: true, ussdDirectory: false });
  });
});


describe("Save On in More", () => {
  it("is dark until the server says it is on, so nobody sees a screen that won't work", () => {
    expect(labels(null)).not.toContain("Save On");
    expect(labels({})).not.toContain("Save On");
    expect(labels({ paySplits: false })).not.toContain("Save On");
    expect(labels({ paySplits: true })).toContain("Save On");
  });

  it("sits under Payments and opens the Save On screen", () => {
    const group = MORE_GROUPS.find((g) => g.links.some((l) => l.route === "/save-on"));
    expect(group?.title).toBe("Payments");
  });

  it("reads the flag from the server's config", () => {
    expect(parseMoreFlags(200, { ok: true, config: { paySplits: true } })).toMatchObject({ paySplits: true });
    expect(parseMoreFlags(200, { ok: true, config: { paySplits: "yes" } })).toEqual({});
  });
});

describe("Paid services in More (dark by default)", () => {
  it.each([
    ["Lender summary", "lenderSummary", "/lender-summary"],
    ["Assess my finances", "aiAssessment", "/ai-assessment"],
    ["Credits", "credits", "/credits"],
  ] as const)("%s shows only on an explicit true, under Documents", (label, flag, route) => {
    expect(labels(null)).not.toContain(label);
    expect(labels({})).not.toContain(label);
    expect(labels({ [flag]: false })).not.toContain(label);
    expect(labels({ [flag]: true })).toContain(label);
    const group = MORE_GROUPS.find((g) => g.links.some((l) => l.route === route));
    expect(group?.title).toBe("Documents");
  });

  it("reads the paid-service and credits flags from the server's config", () => {
    expect(parseMoreFlags(200, { ok: true, config: { lenderSummary: true, aiAssessment: false } })).toEqual({ lenderSummary: true, aiAssessment: false });
    expect(parseMoreFlags(200, { ok: true, config: { lenderSummary: "true" } })).toEqual({});
    expect(parseMoreFlags(200, { ok: true, config: { credits: true } })).toEqual({ credits: true });
    expect(parseMoreFlags(200, { ok: true, config: { credits: "true" } })).toEqual({});
  });
});

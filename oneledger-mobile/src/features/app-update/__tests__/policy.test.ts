import { decideUpdate, parseBuild, parseUpdatePolicy, type UpdatePolicy } from "../policy";

const STORE = "https://play.google.com/store/apps/details?id=me.oneledger.companion";
const policy = (p: Partial<UpdatePolicy>): UpdatePolicy => ({ minBuild: null, latestBuild: null, storeUrl: STORE, ...p });

describe("parseUpdatePolicy", () => {
  it("reads the server's answer", () => {
    expect(parseUpdatePolicy({ ok: true, platform: "android", minBuild: 10, latestBuild: 12, storeUrl: STORE }))
      .toEqual({ minBuild: 10, latestBuild: 12, storeUrl: STORE });
  });

  it("treats nulls as unset", () => {
    expect(parseUpdatePolicy({ ok: true, minBuild: null, latestBuild: null, storeUrl: null }))
      .toEqual({ minBuild: null, latestBuild: null, storeUrl: null });
  });

  it("rejects failures and junk", () => {
    expect(parseUpdatePolicy({ ok: false, error: "not_found" })).toBeNull();
    expect(parseUpdatePolicy(null)).toBeNull();
    expect(parseUpdatePolicy("nope")).toBeNull();
    expect(parseUpdatePolicy({ ok: true, minBuild: "10", latestBuild: 1.5, storeUrl: "http://x" }))
      .toEqual({ minBuild: null, latestBuild: null, storeUrl: null });
  });
});

describe("parseBuild", () => {
  it("accepts the iOS string and the Android number", () => {
    expect(parseBuild("2")).toBe(2);
    expect(parseBuild(11)).toBe(11);
  });
  it("rejects anything else", () => {
    for (const bad of [null, undefined, "", "1.0.0", "abc", 0, -1, 2.5]) expect(parseBuild(bad)).toBeNull();
  });
});

describe("decideUpdate", () => {
  it("requires an update below the minimum", () => {
    expect(decideUpdate(policy({ minBuild: 11, latestBuild: 12 }), 10, null)).toEqual({ kind: "required", storeUrl: STORE });
  });

  it("ignores an earlier Later when the build is required", () => {
    expect(decideUpdate(policy({ minBuild: 11, latestBuild: 12 }), 10, 12).kind).toBe("required");
  });

  it("offers an update below the latest", () => {
    expect(decideUpdate(policy({ minBuild: 9, latestBuild: 12 }), 10, null))
      .toEqual({ kind: "optional", storeUrl: STORE, latestBuild: 12 });
  });

  it("stays quiet after Later until a newer build is published", () => {
    expect(decideUpdate(policy({ latestBuild: 12 }), 10, 12).kind).toBe("none");
    expect(decideUpdate(policy({ latestBuild: 13 }), 10, 12).kind).toBe("optional");
  });

  it("says nothing on the newest build", () => {
    expect(decideUpdate(policy({ minBuild: 12, latestBuild: 12 }), 12, null).kind).toBe("none");
    expect(decideUpdate(policy({ latestBuild: 12 }), 14, null).kind).toBe("none");
  });

  it("fails open", () => {
    expect(decideUpdate(null, 10, null).kind).toBe("none");
    expect(decideUpdate(policy({ minBuild: 11 }), null, null).kind).toBe("none");
    expect(decideUpdate(policy({ minBuild: 11, storeUrl: null }), 10, null).kind).toBe("none");
  });
});

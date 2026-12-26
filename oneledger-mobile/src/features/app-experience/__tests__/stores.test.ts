import { addFavorite, MAX_FAVORITES, moveFavorite, normalizeFavorites, removeFavorite } from "../favorites";
import { laterRecord, parseRecord } from "../discovery";
import { accountKey, deviceKey, getExperienceSnapshot, loadExperience, resetExperienceStoreForTests, saveAccountExperience, saveDeviceExperience } from "../store";

const mockStore = new Map<string, string>();
jest.mock("@/lib/device-store", () => ({
  deviceStore: {
    get: async (k: string) => mockStore.get(k) ?? null,
    set: async (k: string, v: string) => void mockStore.set(k, v),
    remove: async (k: string) => void mockStore.delete(k),
  },
}));
const mockRpc = jest.fn();
const mockSingle = jest.fn();
jest.mock("@/api/supabase", () => ({
  supabase: {
    rpc: (...a: unknown[]) => mockRpc(...a),
    from: () => ({ select: () => ({ eq: () => ({ single: () => mockSingle(), eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }) }), upsert: async () => ({ error: null }) }),
  },
}));


beforeEach(() => {
  mockStore.clear();
  mockRpc.mockReset();
  mockSingle.mockReset();
  resetExperienceStoreForTests();
});

describe("favourites", () => {
  it("keeps known service IDs only, without duplicates, bounded", () => {
    expect(normalizeFavorites(["pay_person", "pay_person", "/admin", "tel:*182#", 7, "buy_airtime"])).toEqual(["pay_person", "buy_airtime"]);
    expect(normalizeFavorites("pay_person")).toEqual([]);
    const all = ["pay_person", "pay_merchant", "buy_electricity", "buy_airtime", "government", "ekash"];
    expect(normalizeFavorites(all)).toHaveLength(MAX_FAVORITES);
  });
  it("adds, removes and reorders without a drag gesture", () => {
    let list = addFavorite([], "pay_person");
    list = addFavorite(list, "buy_airtime");
    expect(moveFavorite(list, "buy_airtime", -1)).toEqual(["buy_airtime", "pay_person"]);
    expect(moveFavorite(list, "pay_person", -1)).toEqual(list);
    expect(removeFavorite(list, "pay_person")).toEqual(["buy_airtime"]);
  });
});

describe("experience store", () => {
  it("reads the cached choice per user and refreshes from the server", async () => {
    mockStore.set(accountKey("a"), "express");
    mockSingle.mockResolvedValue({ data: { app_experience: "classic" }, error: null });
    await loadExperience("a");
    expect(getExperienceSnapshot()).toMatchObject({ userId: "a", account: "classic", loaded: true });
    expect(mockStore.get(accountKey("a"))).toBe("classic");
  });
  it("never shows one person's choice to the next person on this phone", async () => {
    mockStore.set(accountKey("a"), "express");
    mockStore.set(deviceKey("a"), "express");
    mockSingle.mockResolvedValue({ data: null, error: { message: "offline" } });
    await loadExperience("a");
    expect(getExperienceSnapshot().account).toBe("express");
    await loadExperience("b");
    expect(getExperienceSnapshot()).toMatchObject({ userId: "b", account: null, device: "account" });
  });
  it("keeps the cached choice offline", async () => {
    mockStore.set(accountKey("a"), "express");
    mockSingle.mockRejectedValue(new Error("network"));
    await loadExperience("a");
    expect(getExperienceSnapshot().account).toBe("express");
  });
  it("saves through the server-stamped RPC and rolls back with a message on failure", async () => {
    mockSingle.mockResolvedValue({ data: { app_experience: null }, error: null });
    await loadExperience("a");
    mockRpc.mockResolvedValueOnce({ error: null });
    expect(await saveAccountExperience("a", "express")).toBe(true);
    expect(mockRpc).toHaveBeenCalledWith("set_app_experience", { p_experience: "express" });
    expect(getExperienceSnapshot().account).toBe("express");
    mockRpc.mockResolvedValueOnce({ error: { message: "denied" } });
    expect(await saveAccountExperience("a", "classic")).toBe(false);
    expect(getExperienceSnapshot()).toMatchObject({ account: "express", error: expect.stringContaining("Couldn't save") });
  });
  it("a slow read never undoes a choice made while it was on its way", async () => {
    mockStore.set(accountKey("a"), "classic");
    let answer: (v: unknown) => void = () => {};
    mockSingle.mockReturnValue(new Promise((r) => { answer = r; }));
    const loading = loadExperience("a");
    await new Promise((r) => setTimeout(r, 0));
    mockRpc.mockResolvedValue({ error: null });
    await saveAccountExperience("a", "express");
    answer({ data: { app_experience: "classic" }, error: null });
    await loading;
    expect(getExperienceSnapshot().account).toBe("express");
    expect(mockStore.get(accountKey("a"))).toBe("express");
  });
  it("a device override is stored on this phone only, and clearing it follows the account", async () => {
    mockSingle.mockResolvedValue({ data: { app_experience: "express" }, error: null });
    await loadExperience("a");
    await saveDeviceExperience("a", "classic");
    expect(mockStore.get(deviceKey("a"))).toBe("classic");
    expect(mockRpc).not.toHaveBeenCalled();
    await saveDeviceExperience("a", "account");
    expect(mockStore.has(deviceKey("a"))).toBe(false);
  });
});

describe("discovery records", () => {
  it("parses rows defensively", () => {
    expect(parseRecord({ state: "hacked" })).toBeNull();
    expect(parseRecord({ state: "deferred", version: 1, shown_count: 1, updated_at: "2027-01-01T00:00:00Z" })).toMatchObject({ state: "deferred", shownCount: 1 });
  });
  it("a final answer on any device wins over a newer 'presented'", () => {
    const dismissed = { state: "dismissed" as const, version: 1, shownCount: 1, updatedAt: "2027-01-01T00:00:00Z" };
    const presented = { state: "presented" as const, version: 1, shownCount: 1, updatedAt: "2027-02-01T00:00:00Z" };
    expect(laterRecord(presented, dismissed)).toBe(dismissed);
    expect(laterRecord(null, presented)).toBe(presented);
  });
});

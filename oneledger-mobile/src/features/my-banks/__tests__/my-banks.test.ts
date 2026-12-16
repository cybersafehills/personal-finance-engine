import type { ServiceCodeListItem } from "@/features/ussd/types";

import { parsePins, resetPins, togglePin } from "../pins";
import { bankProviders, functionLabel, hasMainMenu, needsDetails, searchProviders } from "../providers";

const mockStore = new Map<string, string>();
let mockReadFails = false;
jest.mock("@/features/auth/SessionProvider", () => ({ useSession: jest.fn() }));
jest.mock("@/lib/device-store", () => ({
  deviceStore: {
    get: async (k: string) => {
      if (mockReadFails) throw new Error("locked");
      return mockStore.get(k) ?? null;
    },
    set: async (k: string, v: string) => void mockStore.set(k, v),
  },
}));

const code = (slug: string, over: Partial<ServiceCodeListItem> = {}): ServiceCodeListItem => ({
  id: slug, slug, category: "banking", name: slug, template: "*1#", acceptsParameters: false, state: "published",
  verified: true, provider: "Bank of Kigali", providerSlug: "bank-of-kigali", providerKind: "bank", intent: null, ...over,
});

describe("bank providers", () => {
  it("groups codes by bank, main menu first, then eKash, then anything else", () => {
    const [bk] = bankProviders([
      code("balance", { intent: "something_new" }),
      code("ekash", { intent: "ekash_transfer" }),
      code("menu", { intent: "open_menu" }),
    ]);
    expect(bk.functions.map((f) => f.slug)).toEqual(["menu", "ekash", "balance"]);
    expect(bk.functions.map((f) => functionLabel(f, bk))).toEqual(["Open Bank of Kigali menu", "Send with eKash", "balance"]);
  });

  it("leaves out government, aggregators, unpublished codes and codes with no provider kind", () => {
    expect(bankProviders([
      code("a", { providerKind: "government" }),
      code("b", { providerKind: "aggregator" }),
      code("c", { state: "temporarily_unavailable" }),
      code("d", { providerKind: undefined }),
    ])).toEqual([]);
  });

  it("knows when a bank's main menu is missing", () => {
    const [bank] = bankProviders([code("ekash", { intent: "ekash_transfer" })]);
    expect(hasMainMenu(bank)).toBe(false);
  });

  it("tells MTN's two eKash codes apart", () => {
    const [mtn] = bankProviders([
      code("menu", { intent: "ekash_transfer" }),
      code("send", { intent: "ekash_transfer", acceptsParameters: true, template: "*182*1*2*{receiver}*{amount}#" }),
    ]);
    expect(mtn.functions.map((f) => functionLabel(f, mtn))).toEqual(["Send with eKash", "Open the eKash menu"]);
    expect(mtn.functions.map(needsDetails)).toEqual([true, false]);
  });

  it("finds a bank by name, by its short name and by code", () => {
    const all = bankProviders([
      code("bk", { template: "*334#" }),
      code("eq", { provider: "Equity Bank Rwanda", providerSlug: "equity-bank-rwanda", template: "*555#" }),
    ]);
    const find = (q: string) => searchProviders(all, q).map((p) => p.slug);
    expect(find("bk")).toEqual(["bank-of-kigali"]);
    expect(find("equity")).toEqual(["equity-bank-rwanda"]);
    expect(find("*334")).toEqual(["bank-of-kigali"]);
    expect(find(" ")).toHaveLength(2);
  });
});

describe("pins", () => {
  const bk = { slug: "bank-of-kigali", name: "Bank of Kigali" };
  beforeEach(() => {
    mockStore.clear();
    mockReadFails = false;
    resetPins();
  });

  it("turns anything stored into a valid list", () => {
    for (const raw of [null, "junk", "{}", "[1,null,{}]"]) expect(parsePins(raw)).toEqual([]);
    expect(parsePins(JSON.stringify([bk, bk]))).toEqual([bk]);
  });

  it("keeps each person's pins apart and toggles off", async () => {
    await togglePin("u1", bk);
    expect(mockStore.get("ol.my-banks.pins.v1.u1")).toBe(JSON.stringify([bk]));
    expect(mockStore.has("ol.my-banks.pins.v1.u2")).toBe(false);
    await togglePin("u1", bk);
    expect(mockStore.get("ol.my-banks.pins.v1.u1")).toBe("[]");
  });

  it("never overwrites saved pins it could not read", async () => {
    mockStore.set("ol.my-banks.pins.v1.u1", JSON.stringify([bk]));
    mockReadFails = true;
    await togglePin("u1", { slug: "other", name: "Other" });
    expect(mockStore.get("ol.my-banks.pins.v1.u1")).toBe(JSON.stringify([bk]));
  });
});

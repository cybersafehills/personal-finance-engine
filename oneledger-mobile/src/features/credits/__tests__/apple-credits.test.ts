import { createCreditPackStore, parsePacksResponse, type PackNativeStore } from "../apple-credits";

const mockPost = jest.fn();
const mockGet = jest.fn();
jest.mock("@/api/bearer", () => ({ bearerPost: (...a: unknown[]) => mockPost(...a), bearerGet: (...a: unknown[]) => mockGet(...a) }));

const USER = "6f1f1c1e-0000-4000-8000-000000000001";
const reply = (status: number, body: object) => ({ kind: "response", status, body });
const tx = (o = {}) => ({ transactionId: "t1", productId: "me.oneledger.credits.50", signedTransaction: "jws-1", ...o });
const order: string[] = [];
const packsOn = reply(200, { ok: true, on: true, packs: [{ productId: "me.oneledger.credits.50", credits: 50, label: "50 credits" }], productIds: ["me.oneledger.credits.50", "me.oneledger.credits.old"] });

function phone(o: Partial<Record<keyof PackNativeStore, unknown>> = {}) {
  return {
    consumables: jest.fn(async (ids: string[]) => ids.map((id) => ({ id, displayPrice: "$4.99", currencyCode: "USD" }))),
    purchase: jest.fn(async () => { order.push("purchase"); return { status: "purchased", transaction: tx() }; }),
    unfinished: jest.fn(async () => []),
    finish: jest.fn(async () => { order.push("finish"); return true; }),
    ...o,
  } as unknown as jest.Mocked<Required<PackNativeStore>>;
}

beforeEach(() => {
  jest.clearAllMocks(); order.length = 0;
  mockGet.mockResolvedValue(packsOn);
  mockPost.mockImplementation(async () => { order.push("submit"); return reply(200, { ok: true, status: "granted", credits: 50, balance: 50 }); });
});

describe("packs for sale", () => {
  it("offers only packs the server lists and Apple prices", async () => {
    const native = phone({ consumables: jest.fn(async () => [{ id: "me.oneledger.credits.50", displayPrice: "$4.99", currencyCode: "USD" }]) });
    const store = createCreditPackStore(native, USER);
    await store.refresh();
    expect(store.packs()).toEqual([{ productId: "me.oneledger.credits.50", credits: 50, label: "50 credits", displayPrice: "$4.99" }]);
    expect(mockGet).toHaveBeenCalledWith("/api/mobile/credits/packs?provider=apple");
  });
  it.each([
    ["credits or purchases are off", reply(200, { ok: true, on: false, packs: [], productIds: [] })],
    ["the catalogue is empty", reply(200, { ok: true, on: true, packs: [], productIds: [] })],
    ["the server refuses", reply(404, { ok: false })],
  ])("offers nothing when %s", async (_n, answer) => {
    mockGet.mockResolvedValue(answer);
    const store = createCreditPackStore(phone(), USER);
    await store.refresh();
    expect(store.packs()).toEqual([]);
  });
  it("offers nothing when Apple has no price for the pack", async () => {
    const store = createCreditPackStore(phone({ consumables: jest.fn(async () => []) }), USER);
    await store.refresh();
    expect(store.packs()).toEqual([]);
  });
  it("offers nothing on an app build without the consumables bridge, and never asks the server", async () => {
    const native = phone();
    delete (native as Partial<PackNativeStore>).consumables;
    const store = createCreditPackStore(native, USER);
    await store.refresh();
    expect(store.packs()).toEqual([]);
    expect(mockGet).not.toHaveBeenCalled();
  });
  it("ignores malformed packs", () => {
    expect(parsePacksResponse(reply(200, { ok: true, on: true, packs: [{ productId: "x", credits: -1 }, { productId: 3 }], productIds: [1, "x"] }) as never))
      .toEqual({ packs: [], productIds: ["x"] });
  });
});

describe("buying", () => {
  const ready = async (native = phone()) => { const store = createCreditPackStore(native, USER); await store.refresh(); return { store, native }; };

  it("buys with the person's own id as the token and finishes only after the server confirmed", async () => {
    const { store, native } = await ready();
    expect(await store.buy("me.oneledger.credits.50")).toEqual({ status: "added", credits: 50, message: "50 credits were added." });
    expect(native.purchase).toHaveBeenCalledWith("me.oneledger.credits.50", USER);
    expect(mockPost).toHaveBeenCalledWith("/api/mobile/credits/apple/transaction", { signedTransaction: "jws-1" });
    expect(order).toEqual(["purchase", "submit", "finish"]);
  });
  it.each([
    ["no answer", { kind: "network" }],
    ["credits switched off after paying", reply(503, { ok: false, error: "not_added_yet", message: "We couldn't add these credits yet. Your purchase is kept and will be added automatically. You won't be charged again." })],
    ["another account", reply(409, { ok: false, error: "belongs_to_another_account", message: "This purchase belongs to a different OneLedger account." })],
  ])("leaves the transaction unfinished when there is %s", async (_n, answer) => {
    mockPost.mockResolvedValue(answer);
    const { store, native } = await ready();
    const r = await store.buy("me.oneledger.credits.50");
    expect(r.status).toBe("pending");
    expect(native.finish).not.toHaveBeenCalled();
  });
  it("a cancelled or pending sheet sends nothing", async () => {
    const { store, native } = await ready(phone({ purchase: jest.fn(async () => ({ status: "cancelled" })) }));
    expect(await store.buy("me.oneledger.credits.50")).toEqual({ status: "cancelled" });
    native.purchase.mockResolvedValueOnce({ status: "pending" } as never);
    expect((await store.buy("me.oneledger.credits.50")).status).toBe("pending");
    expect(mockPost).not.toHaveBeenCalled();
  });
  it("refuses a pack that is not for sale without opening Apple's sheet", async () => {
    const { store, native } = await ready();
    expect((await store.buy("me.oneledger.credits.old")).status).toBe("failed");
    expect(native.purchase).not.toHaveBeenCalled();
  });
});

describe("unfinished purchases", () => {
  it("re-sends pack purchases (including a pack no longer on sale) and leaves subscriptions alone", async () => {
    const native = phone({ unfinished: jest.fn(async () => [tx(), tx({ transactionId: "t2", productId: "me.oneledger.credits.old" }), tx({ transactionId: "s1", productId: "me.oneledger.personal.monthly" })]) });
    const store = createCreditPackStore(native, USER);
    await store.refresh();
    await store.processUnfinished();
    expect(mockPost).toHaveBeenCalledTimes(2);
    expect(native.finish.mock.calls.map((c) => c[0])).toEqual(["t1", "t2"]);
  });
  it("sends one transaction once even when StoreKit reports it twice", async () => {
    let answer!: (v: unknown) => void;
    mockPost.mockImplementation(() => new Promise((r) => { answer = r; }));
    const store = createCreditPackStore(phone(), USER);
    await store.refresh();
    const a = store.onTransaction(tx()), b = store.onTransaction(tx());
    answer(reply(200, { ok: true, status: "duplicate", credits: 50 }));
    await Promise.all([a, b]);
    expect(mockPost).toHaveBeenCalledTimes(1);
  });
  it("tells screens to re-read the balance after credits were added", async () => {
    const store = createCreditPackStore(phone(), USER);
    await store.refresh();
    const seen = jest.fn();
    store.subscribe(seen);
    await store.buy("me.oneledger.credits.50");
    expect(seen).toHaveBeenCalled();
  });
});

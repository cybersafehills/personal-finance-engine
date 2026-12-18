import { PRODUCTS } from "../../../../../web/shared/billing/products";
import { billingVersion } from "../billing";
import { createAppleStore, type NativeStore, type StoreTransaction } from "../apple-store";

const mockPost = jest.fn();
const mockGet = jest.fn();
jest.mock("@/api/bearer", () => ({ bearerPost: (...a: unknown[]) => mockPost(...a), bearerGet: (...a: unknown[]) => mockGet(...a) }));
const mockLoad = jest.fn();
jest.mock("../queries", () => ({ loadPlan: (...a: unknown[]) => mockLoad(...a) }));

const registered = PRODUCTS.map(p => ({ ...p, appleRegistration: "registered" as const }));
const unregistered = PRODUCTS.map(p => ({ ...p, appleRegistration: "unregistered" as const }));
const tx = (o: Partial<StoreTransaction> = {}): StoreTransaction => ({ transactionId: "t1", productId: "me.oneledger.personal.monthly", signedTransaction: "jws-1", ...o });
/** A legacy VIP subscription, retired from sale but still renewing for people who have it. */
const vipTx = (o: Partial<StoreTransaction> = {}) => tx({ transactionId: "v1", productId: "me.oneledger.vip.monthly", signedTransaction: "jws-vip", ...o });
const reply = (status: number, body: object) => ({ kind: "response", status, body });
const PERSONAL = { plan: "personal", interval: "monthly" } as const;
const BUSINESS = { plan: "business", interval: "monthly" } as const;
const order: string[] = [];

function phone(o: Partial<Record<keyof NativeStore, unknown>> = {}) {
  return {
    products: jest.fn(async (ids: string[]) => ids.map(id => ({ id, displayPrice: "$3.99", currencyCode: "USD", groupId: "g", periodDays: 30, trialDays: 7 }))),
    purchase: jest.fn(async () => { order.push("purchase"); return { status: "purchased", transaction: tx() }; }),
    unfinished: jest.fn(async () => []), entitlements: jest.fn(async () => []), latest: jest.fn(async () => null),
    finish: jest.fn(async () => { order.push("finish"); return true; }),
    sync: jest.fn(async () => {}), manage: jest.fn(async () => {}), addListener: jest.fn(), ...o,
  } as unknown as jest.Mocked<NativeStore>;
}
/** What the server answers for each route. */
let intent: object, submit: object;
const open = async (native = phone(), products: typeof PRODUCTS = registered) => {
  const store = createAppleStore(native, { products, wait: async () => {} });
  await store.refresh();
  return { store, native };
};

beforeEach(() => {
  jest.clearAllMocks(); order.length = 0;
  intent = reply(200, { ok: true, appAccountToken: "token-1", appleProductId: "x" });
  submit = reply(200, { ok: true, status: "applied", detail: "purchase" });
  mockGet.mockResolvedValue(reply(200, { ok: true, config: { subscriptions: true } }));
  mockPost.mockImplementation(async (path: string) => { order.push(path.split("/").at(-1)!); return path.endsWith("intents") ? intent : submit; });
  mockLoad.mockResolvedValue({ plan: "personal_plus", storedPlan: "personal_plus", granted: null, trialEndsAt: null, onTrial: false });
});

describe("selling", () => {
  it("sells nothing until the owner has registered the products", async () => {
    const { store, native } = await open(phone(), unregistered);
    expect(store.ready()).toBe(false);
    expect(native.products).not.toHaveBeenCalled();
  });
  it.each([["the server does not sell", reply(200, { ok: true, config: { subscriptions: false } })], ["the server is unreachable", { kind: "network" }]])("sells nothing when %s", async (_n, answer) => {
    mockGet.mockResolvedValue(answer);
    expect((await open()).store.ready()).toBe(false);
  });
  it("sells nothing when the App Store returns no products", async () => {
    expect((await open(phone({ products: jest.fn(async () => []) }))).store.ready()).toBe(false);
  });
  it("shows only the App Store's price, a trial on Personal only, and never a Business trial", async () => {
    const { store } = await open();
    expect(store.offer(PERSONAL)).toEqual({ price: "$3.99", trialDays: 7 });
    expect(store.offer(BUSINESS)).toEqual({ price: "$3.99", trialDays: null });
    expect(store.offer({ plan: "business", interval: "weekly" })).toBeNull();
  });
  it("asks the App Store only for the products on sale: Personal and Business, monthly and yearly", async () => {
    const { native } = await open();
    expect(native.products).toHaveBeenCalledWith(["me.oneledger.personal.monthly", "me.oneledger.personal.yearly", "me.oneledger.business.monthly", "me.oneledger.business.yearly"]);
  });
  it("shows the App Store's price for Personal and Business yearly", async () => {
    const { store } = await open();
    expect(store.offer({ plan: "personal", interval: "yearly" })).toEqual({ price: "$3.99", trialDays: 7 });
    expect(store.offer({ plan: "business", interval: "yearly" })).toEqual({ price: "$3.99", trialDays: null });
  });
  it.each([
    ["VIP monthly", { plan: "vip", interval: "monthly" }],
    ["VIP yearly", { plan: "vip", interval: "yearly" }],
    ["Personal weekly", { plan: "personal", interval: "weekly" }],
    ["VIP weekly", { plan: "vip", interval: "weekly" }],
  ] as const)("offers no price for retired %s", async (_n, selection) => {
    expect((await open()).store.offer(selection)).toBeNull();
  });
  it.each([["a lost connection", { kind: "network" }], ["a 401", reply(401, {})], ["a 429", reply(429, {})], ["a 500", reply(500, {})]])("stays open through %s once it has loaded", async (_n, answer) => {
    const { store } = await open();
    mockGet.mockResolvedValue(answer);
    await store.refresh();
    expect(store.ready()).toBe(true);
  });
  it("closes when the server says it has stopped selling", async () => {
    const { store } = await open();
    mockGet.mockResolvedValue(reply(200, { ok: true, config: { subscriptions: false } }));
    await store.refresh();
    expect(store.ready()).toBe(false);
  });
});

describe("buying", () => {
  it.each([
    ["VIP", { plan: "vip", interval: "monthly" }],
    ["VIP yearly", { plan: "vip", interval: "yearly" }],
    ["a weekly plan", { plan: "personal", interval: "weekly" }],
  ] as const)("cannot buy retired %s, and nothing is asked for or charged", async (_n, selection) => {
    const { store, native } = await open();
    expect(await store.purchase(selection, "s")).toEqual({ status: "failed", message: expect.stringMatching(/Nothing was charged/) });
    expect(mockPost).not.toHaveBeenCalled();
    expect(native.purchase).not.toHaveBeenCalled();
  });
  it("asks the server first, then Apple, then the server, and finishes last", async () => {
    const { store, native } = await open();
    expect(await store.purchase(PERSONAL, "space-1")).toEqual({ status: "confirmed", trialEndsAt: null });
    expect(order).toEqual(["intents", "purchase", "transaction", "finish"]);
    expect(mockPost).toHaveBeenCalledWith("/api/mobile/billing/intents", { workspaceId: "space-1", productKey: "personal_monthly" });
    expect(native.purchase).toHaveBeenCalledWith("me.oneledger.personal.monthly", "token-1");
    expect(mockPost).toHaveBeenLastCalledWith("/api/mobile/billing/apple/transaction", { signedTransaction: "jws-1" });
  });
  it("reports a trial only when the server says the Space is on one", async () => {
    mockLoad.mockResolvedValue({ plan: "personal_plus", storedPlan: "personal_plus", granted: null, trialEndsAt: "2027-01-08T00:00:00Z", onTrial: true });
    expect(await (await open()).store.purchase(PERSONAL, "s")).toEqual({ status: "confirmed", trialEndsAt: "2027-01-08T00:00:00Z" });
  });
  it.each([["cancelled"], ["pending"]] as const)("sends nothing when Apple says %s", async status => {
    const { store } = await open(phone({ purchase: jest.fn(async () => ({ status })) }));
    expect(await store.purchase(PERSONAL, "s")).toEqual({ status });
    expect(order).toEqual(["intents"]);
  });
  it("never opens Apple's sheet when the server refuses", async () => {
    intent = reply(409, { ok: false, error: "apple_account_in_use", message: "Your Apple Account already pays for a plan in another Space." });
    const { store, native } = await open(phone({ latest: jest.fn(async () => tx({ signedTransaction: "old-jws" })) }));
    expect(await store.purchase(PERSONAL, "s")).toEqual({ status: "failed", message: "Your Apple Account already pays for a plan in another Space." });
    expect(mockPost).toHaveBeenCalledWith("/api/mobile/billing/intents", expect.objectContaining({ currentTransaction: "old-jws" }));
    expect(native.purchase).not.toHaveBeenCalled();
  });
  it("never opens Apple's sheet when offline", async () => {
    intent = { kind: "network" };
    const { store, native } = await open();
    expect(await store.purchase(PERSONAL, "s")).toMatchObject({ status: "failed", message: expect.stringMatching(/nothing was started or charged/) });
    expect(native.purchase).not.toHaveBeenCalled();
  });
  it("keeps a payment when the connection drops after it, and sends it again later", async () => {
    submit = { kind: "network" };
    const { store, native } = await open();
    expect(await store.purchase(PERSONAL, "s")).toMatchObject({ status: "processing", message: expect.stringMatching(/won't be charged again/) });
    expect(native.finish).not.toHaveBeenCalled();
    submit = reply(200, { ok: true, status: "applied" });
    native.unfinished.mockResolvedValue([tx()]);
    await store.processUnfinished();
    expect(native.finish).toHaveBeenCalledWith("t1");
  });
  it("says a downgrade starts at the next renewal", async () => {
    // A legacy VIP subscriber moving to Personal: Apple answers with the VIP subscription still running.
    const { store } = await open(phone({ purchase: jest.fn(async () => ({ status: "purchased", transaction: vipTx() })) }));
    expect(await store.purchase(PERSONAL, "s")).toEqual({ status: "scheduled" });
  });
  it("says so when a payment is held for review instead of calling it active", async () => {
    submit = reply(200, { ok: true, status: "skipped", detail: "duplicate_subscription_for_space" });
    expect(await (await open()).store.purchase(PERSONAL, "s")).toMatchObject({ status: "processing", message: expect.stringMatching(/Contact support/) });
  });
  it("does not claim access the server has not given", async () => {
    mockLoad.mockResolvedValue({ plan: "free", storedPlan: "free", granted: null, trialEndsAt: null, onTrial: false });
    expect(await (await open()).store.purchase(PERSONAL, "s")).toMatchObject({ status: "processing" });
  });
  it("does not call an upgrade done while the Space is still on the old paid plan", async () => {
    mockLoad.mockResolvedValue({ plan: "personal_plus", storedPlan: "personal_plus", granted: null, trialEndsAt: null, onTrial: false });
    const native = phone({ purchase: jest.fn(async () => ({ status: "purchased", transaction: tx({ productId: "me.oneledger.business.monthly" }) })) });
    expect(await (await open(native)).store.purchase(BUSINESS, "s")).toMatchObject({ status: "processing" });
  });
  it("does not mistake free access given by OneLedger for the purchase", async () => {
    mockLoad.mockResolvedValue({ plan: "personal_plus", storedPlan: "free", granted: { plan: "personal_plus", endsAt: null }, trialEndsAt: null, onTrial: false });
    expect(await (await open()).store.purchase(PERSONAL, "s")).toMatchObject({ status: "processing" });
  });
  it("ignores a second tap while one purchase is open", async () => {
    let done!: (v: unknown) => void;
    const { store, native } = await open(phone({ purchase: jest.fn(() => new Promise(r => { done = r; })) }));
    const first = store.purchase(PERSONAL, "s");
    await new Promise(r => setTimeout(r, 0));
    expect(await store.purchase(PERSONAL, "s")).toEqual({ status: "cancelled" });
    done({ status: "cancelled" });
    await first;
    expect(native.purchase).toHaveBeenCalledTimes(1);
  });
});

describe("transactions that arrive by themselves", () => {
  it("tell the screens to re-read the plan once the server has applied them", async () => {
    const { store } = await open();
    const before = billingVersion();
    await store.onTransaction(tx());
    expect(billingVersion()).toBeGreaterThan(before);
  });
  it("sends each once even when StoreKit reports it twice", async () => {
    const { store } = await open();
    await Promise.all([store.onTransaction(tx()), store.onTransaction(tx())]);
    expect(order.filter(o => o === "transaction")).toHaveLength(1);
  });
  it("ignores other products", async () => {
    const { store } = await open();
    await store.onTransaction(tx({ productId: "other" }));
    expect(order).toEqual([]);
  });
  it("still sends and finishes a legacy VIP renewal, though VIP is no longer sold", async () => {
    const { store, native } = await open();
    await store.onTransaction(vipTx());
    expect(mockPost).toHaveBeenCalledWith("/api/mobile/billing/apple/transaction", { signedTransaction: "jws-vip" });
    expect(native.finish).toHaveBeenCalledWith("v1");
  });
  it("still sends an unfinished payment for a retired weekly product", async () => {
    const weekly = tx({ transactionId: "w1", productId: "me.oneledger.personal.weekly", signedTransaction: "jws-w" });
    const { store, native } = await open(phone({ unfinished: jest.fn(async () => [weekly]) }));
    await store.processUnfinished();
    expect(mockPost).toHaveBeenCalledWith("/api/mobile/billing/apple/transaction", { signedTransaction: "jws-w" });
    expect(native.finish).toHaveBeenCalledWith("w1");
  });
  it("tells the server about a running legacy VIP subscription when someone buys a plan on sale", async () => {
    const { store, native } = await open(phone({ latest: jest.fn(async () => vipTx()) }));
    await store.purchase(BUSINESS, "s");
    expect(native.latest).toHaveBeenCalledWith(expect.arrayContaining(["me.oneledger.vip.monthly", "me.oneledger.personal.monthly"]));
    expect(mockPost).toHaveBeenCalledWith("/api/mobile/billing/intents", expect.objectContaining({ productKey: "business_monthly", currentTransaction: "jws-vip" }));
  });
  it("leaves another OneLedger account's payment for that account to claim", async () => {
    submit = reply(409, { ok: false, error: "belongs_to_another_account" });
    const { store, native } = await open(phone({ unfinished: jest.fn(async () => [tx()]) }));
    await store.processUnfinished();
    expect(native.finish).not.toHaveBeenCalled();
  });
});

describe("restore", () => {
  const owned = { entitlements: jest.fn(async () => [tx()]) };
  it.each([
    ["applied on a new phone", "applied", true],
    ["already known", "duplicate", true],
  ])("is confirmed by the server when %s", async (_n, status, restored) => {
    submit = reply(200, { ok: true, status });
    const { store, native } = await open(phone(owned));
    expect(await store.restore()).toMatchObject({ restored });
    expect(native.sync).toHaveBeenCalled();
  });
  it("restores a legacy VIP subscription on a new phone", async () => {
    submit = reply(200, { ok: true, status: "applied" });
    const { store } = await open(phone({ entitlements: jest.fn(async () => [vipTx()]) }));
    expect(await store.restore()).toMatchObject({ restored: true });
    expect(mockPost).toHaveBeenCalledWith("/api/mobile/billing/apple/transaction", { signedTransaction: "jws-vip" });
  });
  it("explains each way it can come back empty", async () => {
    expect((await (await open()).store.restore()).message).toMatch(/no active subscription/);
    submit = reply(409, { ok: false, error: "belongs_to_another_account" });
    expect((await (await open(phone(owned))).store.restore()).message).toMatch(/different OneLedger account/);
    submit = { kind: "network" };
    expect((await (await open(phone(owned))).store.restore()).message).toMatch(/couldn't reach OneLedger/);
    expect((await (await open(phone({ sync: jest.fn(async () => { throw new Error("cancelled"); }) }))).store.restore()).message).toMatch(/try again/);
  });
});

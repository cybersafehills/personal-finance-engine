import { resetLocaleForTests, setLocale } from "@/i18n";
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
const tx = (o: Partial<StoreTransaction> = {}): StoreTransaction => ({ transactionId: "t1", productId: "me.oneledger.vip.monthly", signedTransaction: "jws-1", ...o });
const reply = (status: number, body: object) => ({ kind: "response", status, body });
const VIP = { plan: "vip", interval: "monthly" } as const;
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

afterEach(() => resetLocaleForTests());
beforeEach(() => {
  jest.clearAllMocks(); order.length = 0;
  intent = reply(200, { ok: true, appAccountToken: "token-1", appleProductId: "x" });
  submit = reply(200, { ok: true, status: "applied", detail: "purchase" });
  mockGet.mockResolvedValue(reply(200, { ok: true, config: { subscriptions: true } }));
  mockPost.mockImplementation(async (path: string) => { order.push(path.split("/").at(-1)!); return path.endsWith("intents") ? intent : submit; });
  mockLoad.mockResolvedValue({ plan: "household", storedPlan: "household", granted: null, trialEndsAt: null, onTrial: false });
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
  it("can still restore when the App Store returns no products, but not when the server does not sell", async () => {
    const native = phone({ products: jest.fn(async () => []), entitlements: jest.fn(async () => [tx()]) });
    const { store } = await open(native);
    expect(store.canRestore!()).toBe(true);
    expect(await store.restore()).toMatchObject({ restored: true });
    mockGet.mockResolvedValue(reply(200, { ok: true, config: { subscriptions: false } }));
    expect((await open()).store.canRestore!()).toBe(false);
  });
  it("shows only the App Store's price and trial, on Business too", async () => {
    const { store } = await open();
    expect(store.offer(VIP)).toEqual({ price: "$3.99", trialDays: 7 });
    expect(store.offer({ plan: "business", interval: "yearly" })).toEqual({ price: "$3.99", trialDays: 7 });
    expect(store.offer({ plan: "business", interval: "weekly" })).toBeNull();
  });
  it("never asks the App Store for a weekly plan", async () => {
    const { store, native } = await open();
    expect(native.products.mock.calls[0][0].sort()).toEqual(["business", "personal", "vip"].flatMap(p => [`me.oneledger.${p}.monthly`, `me.oneledger.${p}.yearly`]));
    for (const plan of ["personal", "vip"] as const) expect(store.offer({ plan, interval: "weekly" })).toBeNull();
  });
  it("says which plan the phone's Apple Account holds, and nothing when it holds none", async () => {
    expect(await (await open(phone({ entitlements: jest.fn(async () => [tx()]) }))).store.held!()).toEqual({ plan: "vip", interval: "monthly" });
    expect(await (await open()).store.held!()).toBeNull();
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
  it("asks the server first, then Apple, then the server, and finishes last", async () => {
    const { store, native } = await open();
    expect(await store.purchase(VIP, "space-1")).toEqual({ status: "confirmed", trialEndsAt: null });
    expect(order).toEqual(["intents", "purchase", "transaction", "finish"]);
    expect(mockPost).toHaveBeenCalledWith("/api/mobile/billing/intents", { workspaceId: "space-1", productKey: "vip_monthly" });
    expect(native.purchase).toHaveBeenCalledWith("me.oneledger.vip.monthly", "token-1");
    expect(mockPost).toHaveBeenLastCalledWith("/api/mobile/billing/apple/transaction", { signedTransaction: "jws-1" });
  });
  it("reports a trial only when the server says the Space is on one", async () => {
    mockLoad.mockResolvedValue({ plan: "household", storedPlan: "household", granted: null, trialEndsAt: "2027-01-08T00:00:00Z", onTrial: true });
    expect(await (await open()).store.purchase(VIP, "s")).toEqual({ status: "confirmed", trialEndsAt: "2027-01-08T00:00:00Z" });
  });
  it.each([["cancelled"], ["pending"]] as const)("sends nothing when Apple says %s", async status => {
    const { store } = await open(phone({ purchase: jest.fn(async () => ({ status })) }));
    expect(await store.purchase(VIP, "s")).toEqual({ status });
    expect(order).toEqual(["intents"]);
  });
  it("never opens Apple's sheet when the server refuses", async () => {
    intent = reply(409, { ok: false, error: "apple_account_in_use", message: "Your Apple Account already pays for a plan in another Space." });
    const { store, native } = await open(phone({ latest: jest.fn(async () => tx({ signedTransaction: "old-jws" })) }));
    expect(await store.purchase(VIP, "s")).toEqual({ status: "failed", message: "Your Apple Account already pays for a plan in another Space." });
    expect(mockPost).toHaveBeenCalledWith("/api/mobile/billing/intents", expect.objectContaining({ currentTransaction: "old-jws" }));
    expect(native.purchase).not.toHaveBeenCalled();
  });
  it("never opens Apple's sheet when offline", async () => {
    intent = { kind: "network" };
    const { store, native } = await open();
    expect(await store.purchase(VIP, "s")).toMatchObject({ status: "failed", message: expect.stringMatching(/nothing was started or charged/) });
    expect(native.purchase).not.toHaveBeenCalled();
  });
  it("keeps a payment when the connection drops after it, and sends it again later", async () => {
    submit = { kind: "network" };
    const { store, native } = await open();
    expect(await store.purchase(VIP, "s")).toMatchObject({ status: "processing", message: expect.stringMatching(/won't be charged again/) });
    expect(native.finish).not.toHaveBeenCalled();
    submit = reply(200, { ok: true, status: "applied" });
    native.unfinished.mockResolvedValue([tx()]);
    await store.processUnfinished();
    expect(native.finish).toHaveBeenCalledWith("t1");
  });
  it("says a downgrade starts at the next renewal", async () => {
    const { store } = await open(phone({ purchase: jest.fn(async () => ({ status: "purchased", transaction: tx({ productId: "me.oneledger.vip.yearly" }) })) }));
    expect(await store.purchase(VIP, "s")).toEqual({ status: "scheduled" });
  });
  describe("when Apple answers with the subscription that is still running", () => {
    const running = () => phone({ purchase: jest.fn(async () => ({ status: "purchased", transaction: tx({ productId: "me.oneledger.vip.yearly" }) })) });
    it("says it changes at renewal when the server already holds that subscription", async () => {
      submit = reply(200, { ok: true, status: "duplicate", detail: "purchase" });
      expect(await (await open(running())).store.purchase(VIP, "s")).toEqual({ status: "scheduled" });
    });
    it("says the payment is held, not that the plan changes at renewal, when the server stored nothing", async () => {
      submit = reply(200, { ok: true, status: "skipped", detail: "sandbox_space_not_allowed" });
      expect(await (await open(running())).store.purchase(VIP, "s")).toMatchObject({ status: "processing", message: expect.stringMatching(/test payment.*no real money.*plan hasn't changed/) });
    });
    it("says the subscription belongs to another account", async () => {
      submit = reply(409, { ok: false, error: "belongs_to_another_account" });
      expect(await (await open(running())).store.purchase(VIP, "s")).toMatchObject({ status: "processing", message: expect.stringMatching(/different OneLedger account/) });
    });
    it("still says it changes at renewal while the server cannot be reached", async () => {
      submit = { kind: "network" };
      expect(await (await open(running())).store.purchase(VIP, "s")).toEqual({ status: "scheduled" });
    });
  });
  it("says a payment for another account belongs to that account", async () => {
    submit = reply(409, { ok: false, error: "belongs_to_another_account" });
    expect(await (await open()).store.purchase(VIP, "s")).toMatchObject({ status: "processing", message: expect.stringMatching(/different OneLedger account/) });
  });
  it("says so when a payment is held for review instead of calling it active", async () => {
    submit = reply(200, { ok: true, status: "skipped", detail: "duplicate_subscription_for_space" });
    expect(await (await open()).store.purchase(VIP, "s")).toMatchObject({ status: "processing", message: expect.stringMatching(/Contact support/) });
  });
  it("does not claim access the server has not given", async () => {
    mockLoad.mockResolvedValue({ plan: "free", storedPlan: "free", granted: null, trialEndsAt: null, onTrial: false });
    expect(await (await open()).store.purchase(VIP, "s")).toMatchObject({ status: "processing" });
  });
  it("does not call an upgrade done while the Space is still on the old paid plan", async () => {
    mockLoad.mockResolvedValue({ plan: "personal_plus", storedPlan: "personal_plus", granted: null, trialEndsAt: null, onTrial: false });
    expect(await (await open()).store.purchase(VIP, "s")).toMatchObject({ status: "processing" });
  });
  it("does not mistake free access given by OneLedger for the purchase", async () => {
    mockLoad.mockResolvedValue({ plan: "household", storedPlan: "free", granted: { plan: "household", endsAt: null }, trialEndsAt: null, onTrial: false });
    expect(await (await open()).store.purchase(VIP, "s")).toMatchObject({ status: "processing" });
  });
  it("ignores a second tap while one purchase is open", async () => {
    let done!: (v: unknown) => void;
    const { store, native } = await open(phone({ purchase: jest.fn(() => new Promise(r => { done = r; })) }));
    const first = store.purchase(VIP, "s");
    await new Promise(r => setTimeout(r, 0));
    expect(await store.purchase(VIP, "s")).toEqual({ status: "cancelled" });
    done({ status: "cancelled" });
    await first;
    expect(native.purchase).toHaveBeenCalledTimes(1);
  });
});

describe("when the server does not give the plan", () => {
  // Paid at Apple. Finished only when the server answered for good; otherwise it is sent again.
  it.each([
    ["a test payment in a Space not set up for tests", reply(200, { ok: true, status: "skipped", detail: "sandbox_space_not_allowed" }), /test payment/, true],
    ["test payments switched off", reply(200, { ok: true, status: "skipped", detail: "sandbox_disabled" }), /test payment/, true],
    ["a payment kept for review", reply(200, { ok: true, status: "skipped", detail: "no_account_token" }), /Contact support/, true],
    ["another account's payment", reply(409, { ok: false, error: "belongs_to_another_account" }), /different OneLedger account/, false],
    ["a payment it cannot verify", reply(422, { ok: false, error: "rejected", message: "That purchase couldn't be verified." }), /couldn't check it.*don't buy again/, false],
    ["two-step verification owed", reply(403, { ok: false, error: "mfa_required" }), /two-step verification.*Restore purchases/, false],
    ["selling switched off meanwhile", reply(404, { ok: false, error: "not_found" }), /won't be charged again/, false],
    ["a server fault", reply(500, { ok: false, error: "server_error" }), /won't be charged again/, false],
    ["too many requests", reply(429, { ok: false, error: "rate_limited" }), /won't be charged again/, false],
  ])("explains %s, and finishes only what is settled", async (_n, answer, text, finished) => {
    submit = answer;
    const { store, native } = await open();
    expect(await store.purchase(VIP, "s")).toMatchObject({ status: "processing", message: expect.stringMatching(text) });
    expect(native.finish).toHaveBeenCalledTimes(finished ? 1 : 0);
  });
  it("adds the plan through Restore once the Space can take test payments", async () => {
    submit = reply(200, { ok: true, status: "skipped", detail: "sandbox_space_not_allowed" });
    const { store } = await open(phone({ entitlements: jest.fn(async () => [tx()]) }));
    expect(await store.restore()).toMatchObject({ restored: false, message: expect.stringMatching(/test payment/) });
    submit = reply(200, { ok: true, status: "applied" });
    expect(await store.restore()).toMatchObject({ restored: true });
  });
  it.each(["not_found", "product_unavailable", "apple_account_in_use", "forbidden", "plan_space_type_unavailable", "already_subscribed", "access_already_granted", "subscribed_elsewhere"])("says %s in French before Apple is asked", async code => {
    setLocale("fr", { persist: false });
    intent = reply(409, { ok: false, error: code, message: "English sentence" });
    const { store, native } = await open();
    const result = await store.purchase(VIP, "s");
    expect(result).toMatchObject({ status: "failed", message: expect.stringMatching(/Espace|formule|abonnement/) });
    expect(native.purchase).not.toHaveBeenCalled();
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
  it("explains each way it can come back empty", async () => {
    expect((await (await open()).store.restore()).message).toMatch(/no active subscription/);
    submit = reply(409, { ok: false, error: "belongs_to_another_account" });
    expect((await (await open(phone(owned))).store.restore()).message).toMatch(/different OneLedger account/);
    submit = { kind: "network" };
    expect((await (await open(phone(owned))).store.restore()).message).toMatch(/couldn't reach OneLedger/);
    expect((await (await open(phone({ sync: jest.fn(async () => { throw new Error("cancelled"); }) }))).store.restore()).message).toMatch(/try again/);
  });
});

import { billingAvailable, connectBillingProvider, manageSubscriptionUrl, purchasePlan, restorePurchases, startTrial, storePrice, type BillingProvider } from "../billing";
import { APPLE_STANDARD_EULA, subscriptionDisclosure, termsUrl } from "../disclosure";
import { plansVisible } from "../visibility";

const sel = { plan: "personal", interval: "monthly" } as const;
const fake = (over: Partial<BillingProvider> = {}): BillingProvider => ({
  ready: () => true,
  purchase: async () => ({ ok: true, status: "active", endsAt: null }),
  restore: async () => ({ restored: 1 }),
  priceLabel: () => "$1.99",
  ...over,
});
afterEach(() => connectBillingProvider(null));

describe("billing with no provider connected", () => {
  it("is dark: nothing is offered, started, restored or charged", async () => {
    expect(billingAvailable()).toBe(false);
    expect(plansVisible()).toBe(false);
    expect(await startTrial(sel)).toEqual({ ok: false, message: "Free trials aren't available yet. Nothing was started or charged." });
    expect(await purchasePlan(sel)).toMatchObject({ ok: false, cancelled: false });
    expect(await restorePurchases()).toEqual({ message: "Restoring purchases isn't available yet." });
    expect(storePrice(sel)).toBeNull();
  });
  it("a provider that is not ready keeps it dark", () => {
    connectBillingProvider(fake({ ready: () => false }));
    expect(billingAvailable()).toBe(false);
    expect(plansVisible()).toBe(false);
  });
});

describe("billing with a provider", () => {
  it("shows plans once ready and prices in the store's own currency", () => {
    connectBillingProvider(fake());
    expect(plansVisible()).toBe(true);
    expect(storePrice(sel)).toBe("$1.99");
  });
  it("a trial is only reported when the server confirmed a trial", async () => {
    connectBillingProvider(fake({ purchase: async () => ({ ok: true, status: "trialing", endsAt: "2027-03-17T00:00:00Z" }) }));
    expect(await startTrial(sel)).toEqual({ ok: true, endsAt: "2027-03-17T00:00:00Z" });
    // A paid subscription (no trial for this Apple ID) is never shown as "Your trial has started".
    connectBillingProvider(fake());
    expect(await startTrial(sel)).toMatchObject({ ok: false });
  });
  it("a cancelled purchase sheet is silent and a failure is an honest message", async () => {
    connectBillingProvider(fake({ purchase: async () => ({ ok: false, cancelled: true, message: "x" }) }));
    expect(await startTrial(sel)).toEqual({ ok: false, message: "" });
    connectBillingProvider(fake({ purchase: async () => { throw new Error("storekit"); } }));
    const result = await purchasePlan(sel);
    expect(result).toMatchObject({ ok: false, cancelled: false });
    expect(JSON.stringify(result)).not.toContain("storekit");
  });
  it("Restore reports what happened and survives a failing store", async () => {
    connectBillingProvider(fake());
    expect((await restorePurchases()).message).toMatch(/restored/);
    connectBillingProvider(fake({ restore: async () => ({ restored: 0 }) }));
    expect((await restorePurchases()).message).toMatch(/no purchases/);
    connectBillingProvider(fake({ restore: async () => { throw new Error("offline"); } }));
    expect((await restorePurchases()).message).toMatch(/Couldn't restore/);
  });
  it("points to the store's subscription manager", () => {
    expect(manageSubscriptionUrl()).toBe("https://apps.apple.com/account/subscriptions");
  });
});

describe("subscription disclosure (Guideline 3.1.2)", () => {
  it("states the title, length, price, store charge, automatic renewal and how to cancel", () => {
    const text = subscriptionDisclosure(sel, { storePrice: "$1.99", trialDays: null, store: "apple" }).join(" ");
    for (const part of ["OneLedger Personal", "Monthly", "$1.99 per month", "charged to your Apple ID", "renews automatically", "at least 24 hours", "Settings > Apple ID > Subscriptions"]) expect(text).toContain(part);
  });
  it("leads with the trial, then the price that follows it", () => {
    expect(subscriptionDisclosure({ plan: "vip", interval: "yearly" }, { storePrice: null, trialDays: 7, store: "apple" })[1]).toBe("7 days free, then RWF 72,000 per year.");
  });
  it("names Google Play on Android", () => {
    expect(subscriptionDisclosure(sel, { storePrice: "$1.99", trialDays: null, store: "google" }).join(" ")).toContain("Google Play");
  });
  it("links Apple's standard licence unless the owner publishes Terms", () => {
    expect(termsUrl()).toBe(APPLE_STANDARD_EULA);
    process.env.EXPO_PUBLIC_TERMS_URL = "https://www.oneledger.me/terms";
    expect(termsUrl()).toBe("https://www.oneledger.me/terms");
    delete process.env.EXPO_PUBLIC_TERMS_URL;
  });
});

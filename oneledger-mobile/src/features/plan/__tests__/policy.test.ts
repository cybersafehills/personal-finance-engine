import { LIMITS, TRIAL_PLANS, canCreate } from "../policy";

it("reads stored tiers as commercial plans without inventing one for Free", () => {
  expect(canCreate("free", "wallets", 99)).toBe(true);
  expect(canCreate(null, "wallets", 99)).toBe(true);
});
it("stops only the creation past the Personal allowance", () => {
  expect(canCreate("personal_plus", "wallets", 4)).toBe(true);
  expect(canCreate("personal_plus", "wallets", 5)).toBe(false);
  expect(canCreate("personal_plus", "goals", 3)).toBe(false);
  expect(canCreate("personal_plus", "budgets", 5)).toBe(false);
  // Someone already over the limit simply cannot add more; nothing is removed.
  expect(canCreate("personal_plus", "wallets", 9)).toBe(false);
});
it("leaves VIP unlimited and caps Business at three authorised users", () => {
  expect(canCreate("household", "wallets", 500)).toBe(true);
  expect(LIMITS.business.members).toBe(3);
  expect(canCreate("business", "members", 3)).toBe(false);
  expect(canCreate("business", "members", 2)).toBe(true);
});
it("offers no trial on Business", () => {
  expect(TRIAL_PLANS).toEqual(["personal", "vip"]);
});

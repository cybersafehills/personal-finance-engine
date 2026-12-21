import { FREE_LIMITS, LIMITS, TRIAL_PLANS, canCreate } from "../policy";

it("limits Free below Personal and never blocks an unknown tier", () => {
  expect(canCreate("free", "wallets", 0)).toBe(true);
  expect(canCreate("free", "wallets", 1)).toBe(false);
  expect(canCreate("free", "budgets", 0)).toBe(false);
  expect(canCreate("free", "goals", 0)).toBe(false);
  expect(canCreate("free", "wallets", 2)).toBe(false);
  expect(canCreate("free", "goals", 1)).toBe(false);
  for (const kind of ["wallets", "budgets", "goals"] as const) {
    expect(FREE_LIMITS[kind]!).toBeLessThan(LIMITS.personal[kind]!);
  }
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
it("leaves Plus wallets unlimited and caps Business at three people, owner included", () => {
  expect(canCreate("household", "wallets", 500)).toBe(true);
  expect(LIMITS.business.members).toBe(3);
  expect(canCreate("business", "members", 3)).toBe(false);
  expect(canCreate("business", "members", 2)).toBe(true);
});
it("offers the trial on every paid plan", () => {
  expect(TRIAL_PLANS).toEqual(["personal", "vip", "business"]);
});

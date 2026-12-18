import { FREE_LIMITS, LIMITS, TRIAL_PLANS, canCreate } from "../policy";

it("allows Free one wallet, no monthly budgets and one goal, and never blocks an unknown tier", () => {
  expect(canCreate("free", "wallets", 0)).toBe(true);
  expect(canCreate("free", "wallets", 1)).toBe(false);
  expect(canCreate("free", "budgets", 0)).toBe(false);
  expect(canCreate("free", "goals", 0)).toBe(true);
  expect(canCreate("free", "goals", 1)).toBe(false);
  expect(canCreate("free", "members", 1)).toBe(false);
  expect(FREE_LIMITS).toEqual({ wallets: 1, budgets: 0, goals: 1, members: 1 });
  // Upgrading to Personal never reduces an allowance.
  for (const kind of ["wallets", "budgets", "goals", "members"] as const) {
    const personal = LIMITS.personal[kind];
    if (personal !== null) expect(FREE_LIMITS[kind]!).toBeLessThanOrEqual(personal);
  }
  expect(canCreate(null, "wallets", 99)).toBe(true);
});
it("leaves Personal uncapped except for sharing", () => {
  expect(LIMITS.personal).toEqual({ wallets: null, budgets: null, goals: null, members: 1 });
  expect(canCreate("personal_plus", "wallets", 500)).toBe(true);
  expect(canCreate("personal_plus", "budgets", 500)).toBe(true);
  expect(canCreate("personal_plus", "goals", 500)).toBe(true);
  // Sharing is a Business feature: someone already alone on the Space cannot add a member.
  expect(canCreate("personal_plus", "members", 1)).toBe(false);
});
it("has no transaction limit on any plan", () => {
  for (const limits of [FREE_LIMITS, ...Object.values(LIMITS)]) expect(Object.keys(limits)).not.toContain("transactions");
});
it("leaves VIP unlimited and caps Business at three people, owner included", () => {
  expect(canCreate("household", "wallets", 500)).toBe(true);
  expect(LIMITS.business.members).toBe(3);
  expect(canCreate("business", "members", 3)).toBe(false);
  expect(canCreate("business", "members", 2)).toBe(true);
});
it("offers the trial on Personal only: no trial on Business or retired VIP", () => {
  expect(TRIAL_PLANS).toEqual(["personal"]);
  expect(TRIAL_PLANS).not.toContain("business");
  expect(TRIAL_PLANS).not.toContain("vip");
});

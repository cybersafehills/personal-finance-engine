import { createDraftBudget, type PendingDraft } from "../budget-lifecycle";
import { budgetSession } from "../budget-session";

jest.mock("@/api/supabase", () => ({ supabase: null }));
jest.mock("../budget-session", () => ({ budgetSession: jest.fn() }));

const scope = { workspaceId: "space-a", userId: "user-a" };
const draft: PendingDraft = {
  id: "draft-a", name: "November", currency: "RWF", start: "2026-11-01", end: "2026-11-30",
  frequency: "monthly", incomeMinor: "123",
  percentages: { ESSENTIALS: 50, INVESTING: 15, EMERGENCY: 5, WANTS: 30 },
};

function answer(data: unknown, error: unknown) {
  jest.mocked(budgetSession).mockResolvedValue({ rpc: jest.fn().mockResolvedValue({ data, error }) } as never);
}

it("reads the database's plan refusal instead of calling it unconfirmed", async () => {
  // As check_plan_limit raises it.
  answer(null, { code: "23514", message: "plan_limit_reached:budgets", hint: "limit=0;plan=free" });
  expect(await createDraftBudget(scope, draft)).toEqual({
    kind: "plan_limit", error: { code: "plan_limit_reached", kind: "budgets", limit: 0, plan: "free" },
  });
});

it("keeps the other answers as they were", async () => {
  answer("draft-a", null);
  expect(await createDraftBudget(scope, draft)).toBe("saved");
  answer(null, { code: "42501", message: "budget_edit_denied" });
  expect(await createDraftBudget(scope, draft)).toBe("denied");
  answer(null, { code: "23514", message: "another check" });
  expect(await createDraftBudget(scope, draft)).toBe("unconfirmed");
  answer(null, { code: "", message: "Network request failed" });
  expect(await createDraftBudget(scope, draft)).toBe("unconfirmed");
});

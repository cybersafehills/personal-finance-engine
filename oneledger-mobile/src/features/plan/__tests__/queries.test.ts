import { loadPlan } from "@/features/plan/queries";

const mockRead = jest.fn();
jest.mock("@/api/supabase", () => ({ get supabase() { return { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: () => mockRead() }) }) }) }; } }));

const NOW = Date.parse("2026-11-29T00:00:00Z");

describe("loadPlan", () => {
  it("reads the plan and a running or finished trial", async () => {
    mockRead.mockResolvedValue({ data: { plan: "household", trial_ends_at: "2026-12-10T00:00:00Z" }, error: null });
    expect(await loadPlan("w", NOW)).toEqual({ plan: "household", trialEndsAt: "2026-12-10T00:00:00Z", onTrial: true });
    mockRead.mockResolvedValue({ data: { plan: "household", trial_ends_at: "2026-11-01T00:00:00Z" }, error: null });
    expect((await loadPlan("w", NOW)).onTrial).toBe(false);
  });

  it("treats a Space with no row as Free", async () => {
    mockRead.mockResolvedValue({ data: null, error: null });
    expect(await loadPlan("w", NOW)).toEqual({ plan: "free", trialEndsAt: null, onTrial: false });
  });

  it("never turns a failed or unknown answer into Free", async () => {
    mockRead.mockResolvedValue({ data: null, error: { message: "x" } });
    await expect(loadPlan("w", NOW)).rejects.toBeTruthy();
    mockRead.mockResolvedValue({ data: { plan: "platinum", trial_ends_at: null }, error: null });
    await expect(loadPlan("w", NOW)).rejects.toBeTruthy();
  });
});

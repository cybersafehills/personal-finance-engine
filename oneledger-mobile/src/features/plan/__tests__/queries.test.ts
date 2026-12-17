import { loadPlan } from "@/features/plan/queries";

const mockRead = jest.fn();
jest.mock("@/api/supabase", () => ({ supabase: { rpc: (...a: unknown[]) => mockRead(...a) } }));

const NOW = Date.parse("2026-11-29T00:00:00Z");
const answer = (o: object = {}) => ({ data: { plan: "free", stored_plan: "free", trial_ends_at: null, granted_plan: null, grant_expires_at: null, ...o }, error: null });

describe("loadPlan", () => {
  it("reads the plan and a running or finished trial", async () => {
    mockRead.mockResolvedValue(answer({ plan: "household", stored_plan: "household", trial_ends_at: "2026-12-10T00:00:00Z" }));
    expect(await loadPlan("w", NOW)).toEqual({ plan: "household", storedPlan: "household", trialEndsAt: "2026-12-10T00:00:00Z", onTrial: true, granted: null });
    expect(mockRead).toHaveBeenCalledWith("get_space_plan", { p_workspace: "w" });
    mockRead.mockResolvedValue(answer({ plan: "household", stored_plan: "household", trial_ends_at: "2026-11-01T00:00:00Z" }));
    expect((await loadPlan("w", NOW)).onTrial).toBe(false);
  });

  it("keeps free access given by OneLedger apart from what is billed", async () => {
    mockRead.mockResolvedValue(answer({ plan: "household", granted_plan: "household", grant_expires_at: "2027-02-28T21:59:59Z" }));
    expect(await loadPlan("w", NOW)).toMatchObject({ plan: "household", storedPlan: "free", onTrial: false, granted: { plan: "household", endsAt: "2027-02-28T21:59:59Z" } });
    mockRead.mockResolvedValue(answer({ plan: "household", granted_plan: "household" }));
    expect((await loadPlan("w", NOW)).granted).toEqual({ plan: "household", endsAt: null, earned: false });
    mockRead.mockResolvedValue(answer({ plan: "household", granted_plan: "household", grant_source: "referral" }));
    expect((await loadPlan("w", NOW)).granted).toMatchObject({ earned: true });
  });

  it("never turns a failed or unknown answer into Free", async () => {
    for (const bad of [{ data: null, error: { message: "x" } }, { data: null, error: null }, answer({ plan: "platinum" })]) {
      mockRead.mockResolvedValue(bad);
      await expect(loadPlan("w", NOW)).rejects.toBeTruthy();
    }
  });
});

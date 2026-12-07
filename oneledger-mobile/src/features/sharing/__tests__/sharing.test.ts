import { loadSharedSources, makePrivate, pauseSharing, resumeSharing, shareSource, stopSharing, type SharedSource } from "@/features/sharing/sharing";

const mockFlags = jest.fn();
jest.mock("@/api/mobile-api", () => ({ fetchMoreFlags: () => mockFlags() }));
const mockRpc = jest.fn();
const mockQuery = jest.fn();
const mockGetUser = jest.fn();
jest.mock("@/api/supabase", () => ({ get supabase() {
  return {
    auth: { getUser: () => mockGetUser() },
    rpc: (...a: unknown[]) => mockRpc(...a),
    from: () => ({ select: () => ({ eq: () => ({ order: () => mockQuery() }) }) }),
  };
} }));

const link = (workspaceId: string, paused: boolean) => ({ workspaceId, workspaceName: "H", mode: "share_account" as const, paused, isDefault: false });
const source: SharedSource = { id: "s", name: "MoMo", provider: "mtn_momo", currency: "RWF", maskedIdentifier: null, ceiling: "share_account", links: [link("live", false), link("held", true)] };

beforeEach(() => {
  jest.clearAllMocks();
  mockFlags.mockResolvedValue({ spaces: true });
  mockRpc.mockResolvedValue({ error: null });
  mockGetUser.mockResolvedValue({ data: { user: { id: "me" } }, error: null });
});

describe("account sharing", () => {
  it("never reports accounts it could not read", async () => {
    mockQuery.mockResolvedValue({ data: null, error: { message: "x" } });
    await expect(loadSharedSources()).rejects.toThrow();
  });

  it("drops ended shares and keeps paused ones", async () => {
    const row = (workspace_id: string, status: string) => ({ workspace_id, status, visibility_mode: "share_account", is_default_target: false, workspaces: { name: "Home" } });
    mockQuery.mockResolvedValue({ data: [{ id: "s", display_name: "MoMo", provider: "mtn_momo", currency: "RWF", masked_identifier: null, visibility_mode: "share_account", source_space_links: [row("a", "active"), row("b", "paused"), row("c", "revoked")] }], error: null });
    const [read] = await loadSharedSources();
    expect(read.links.map((l) => [l.workspaceId, l.paused])).toEqual([["a", false], ["b", true]]);
  });

  it("does not widen sharing unless the server says it is on", async () => {
    for (const flags of [null, {}, { spaces: false }]) {
      mockFlags.mockResolvedValue(flags);
      expect((await shareSource("s", "h", "share_transactions", false)).ok).toBe(false);
      expect((await resumeSharing("s", "h")).ok).toBe(false);
    }
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it("always lets sharing be reduced", async () => {
    mockFlags.mockResolvedValue(null);
    await pauseSharing("s", "h");
    await stopSharing("s", "h");
    expect(mockRpc.mock.calls.map((c) => c[1].p_status)).toEqual(["paused", "revoked"]);
    expect(mockFlags).not.toHaveBeenCalled();
  });

  it("shares with exactly what was chosen", async () => {
    await shareSource("s", "h", "share_transactions", true);
    expect(mockRpc).toHaveBeenCalledWith("allocate_source_to_space", { p_source_id: "s", p_workspace_id: "h", p_visibility_mode: "share_transactions", p_is_default: true });
  });

  it("ends paused shares too when making an account private", async () => {
    expect(await makePrivate(source)).toEqual({ ok: true });
    expect(mockRpc.mock.calls).toEqual([
      ["set_source_visibility", { p_source_id: "s", p_visibility_mode: "personal_only" }],
      ["set_source_space_link_status", { p_source_id: "s", p_workspace_id: "held", p_status: "revoked" }],
    ]);
  });

  it("says so when a paused share could not be ended", async () => {
    mockRpc.mockResolvedValueOnce({ error: null }).mockResolvedValueOnce({ error: { message: "boom" } });
    expect(await makePrivate(source)).toMatchObject({ ok: false, message: expect.stringMatching(/paused share/) });
  });

  it("hides unexpected database text but keeps the plain rules", async () => {
    mockRpc.mockResolvedValue({ error: { message: "relation secret does not exist" } });
    expect(await stopSharing("s", "h")).toEqual({ ok: false, message: "Couldn't save that change. Please try again." });
    mockRpc.mockResolvedValue({ error: { message: "Only the owner of a financial source can change its sharing." } });
    expect(await stopSharing("s", "h")).toMatchObject({ message: expect.stringMatching(/^Only the owner/) });
  });
});

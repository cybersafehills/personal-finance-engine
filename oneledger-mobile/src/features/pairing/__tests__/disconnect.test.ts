import { disconnectIphone } from "../pairing";

const mockRpc = jest.fn();
const mockStatus = jest.fn();
jest.mock("@/api/supabase", () => ({
  supabase: {
    rpc: (...args: unknown[]) => mockRpc(...args),
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: () => mockStatus() }) }) }),
  },
}));
jest.mock("@/api/bearer", () => ({ bearerGet: jest.fn() }));
jest.mock("@/features/capture/capture", () => ({ captureIsDemo: false, pairDevice: jest.fn() }));
jest.mock("expo-crypto", () => ({ getRandomBytes: (n: number) => new Uint8Array(n).fill(10) }));

const row = (status: string) => ({ data: { status, created_at: "2026-12-01T00:00:00Z", last_used_at: null }, error: null });

beforeEach(() => { mockRpc.mockReset(); mockStatus.mockReset(); });

it("replaces the phone's key on the server with one nobody holds", async () => {
  mockRpc.mockResolvedValue({ error: null });
  expect(await disconnectIphone("cred-9")).toBe(true);
  expect(mockRpc).toHaveBeenCalledWith("rotate_device_credential", {
    p_device_credential_id: "cred-9",
    p_credential_hash: "0a".repeat(32),
    p_credential_prefix: "pfe_none",
  });
});

it("counts a key that is already off as disconnected, and nothing else", async () => {
  mockRpc.mockResolvedValue({ error: { message: "Active device credential not found." } });
  mockStatus.mockResolvedValue(row("revoked"));
  expect(await disconnectIphone("cred-9")).toBe(true);
  mockStatus.mockResolvedValue(row("active"));
  expect(await disconnectIphone("cred-9")).toBe(false);
  mockStatus.mockResolvedValue({ data: null, error: { message: "offline" } });
  expect(await disconnectIphone("cred-9")).toBe(false);
});

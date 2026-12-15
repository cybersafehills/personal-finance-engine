import { deriveSyncStatus, explainError } from "../status";

const none = { pending: 0, inFlight: 0, retrying: 0, needsAttention: 0, conflicts: 0 };
const base = { available: true, online: true, syncing: false, summary: none, authNeeded: false };

describe("deriveSyncStatus", () => {
  it("agrees in number when changes clash", () => {
    expect(deriveSyncStatus({ ...base, summary: { ...none, conflicts: 1 } }).detail).toMatch(/^1 change clashes with/);
    expect(deriveSyncStatus({ ...base, summary: { ...none, conflicts: 2 } }).detail).toMatch(/^2 changes clash with/);
  });

  it("never calls an unfinished first download or a failed sync up to date", () => {
    expect(deriveSyncStatus({ ...base, hasSynced: false }).label).toBe("First sync pending");
    expect(deriveSyncStatus({ ...base, syncFailed: true }).kind).toBe("attention");
    expect(deriveSyncStatus({ ...base, syncFailed: true, syncing: true }).kind).toBe("syncing");
  });
  it("up to date", () => expect(deriveSyncStatus(base).kind).toBe("synced"));
  it("offline with saved changes", () => {
    const s = deriveSyncStatus({ ...base, online: false, summary: { ...none, pending: 2 } });
    expect(s).toMatchObject({ kind: "offline", label: "Offline · 2 saved" });
  });
  it("syncing", () => expect(deriveSyncStatus({ ...base, syncing: true }).kind).toBe("syncing"));
  it("pending", () => expect(deriveSyncStatus({ ...base, summary: { ...none, retrying: 1 } }).label).toBe("1 to sync"));
  it("attention wins over offline", () => expect(deriveSyncStatus({ ...base, online: false, summary: { ...none, needsAttention: 1 } }).kind).toBe("attention"));
  it("auth needed", () => expect(deriveSyncStatus({ ...base, authNeeded: true }).label).toBe("Sign in to sync"));
  it("unavailable build", () => expect(deriveSyncStatus({ ...base, available: false }).kind).toBe("unavailable"));
});
describe("explainError", () => {
  it("never echoes unknown input", () => expect(explainError("<script>")).toBe("This couldn't be sent."));
  it("maps server codes", () => expect(explainError("server_503")).toMatch(/trouble/));
});

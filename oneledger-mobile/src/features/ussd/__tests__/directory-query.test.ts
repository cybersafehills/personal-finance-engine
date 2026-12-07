import { openTestDb } from "@/offline/test-db";
import { setOfflineRuntime } from "@/offline/runtime";
import { writeDirectoryCache } from "../directory-cache";
import { getDirectorySnapshot } from "../queries";
import type { ServiceCodeListItem } from "../types";

const mockRead = jest.fn();
jest.mock("@/api/bearer", () => ({ bearerPost: jest.fn() }));
jest.mock("@/api/supabase", () => ({ supabase: { from: () => ({ select: () => ({ order: () => ({ limit: () => mockRead() }) }) }) } }));
jest.mock("@/features/pay/payment-accounts", () => ({ activeWorkspace: jest.fn() }));
const code: ServiceCodeListItem = { id: "code", slug: "balance", category: "mobile_money", name: "Balance", template: "*123#", provider: "Test", providerSlug: "test", verified: true, acceptsParameters: false, state: "published" };
beforeEach(() => mockRead.mockReset());
afterEach(() => setOfflineRuntime(null));
it("uses an encrypted cached directory only after a transport failure", async () => {
  const { db, close } = await openTestDb();
  try {
    setOfflineRuntime({ db, userId: "owner", bootstrapped: true });
    await writeDirectoryCache(db, [code]);
    mockRead.mockResolvedValue({ data: null, error: { message: "TypeError: Network request failed", code: "" } });
    const snapshot = await getDirectorySnapshot();
    expect(snapshot.codes).toEqual([code]);
    expect(snapshot.cachedAt).not.toBeNull();
  } finally { close(); }
});
it("never falls back to cache after an authorization refusal", async () => {
  const { db, close } = await openTestDb();
  try {
    setOfflineRuntime({ db, userId: "owner", bootstrapped: true });
    await writeDirectoryCache(db, [code]);
    mockRead.mockResolvedValue({ data: null, error: { message: "permission denied", code: "42501" } });
    await expect(getDirectorySnapshot()).rejects.toMatchObject({ code: "42501" });
  } finally { close(); }
});
it("does not return another account's in-flight result after a runtime change", async () => {
  const { db, close } = await openTestDb();
  try {
    setOfflineRuntime({ db, userId: "owner", bootstrapped: true });
    let finish!: (value: unknown) => void;
    mockRead.mockReturnValue(new Promise(resolve => { finish = resolve; }));
    const pending = getDirectorySnapshot();
    setOfflineRuntime(null);
    finish({ data: [], error: null });
    await expect(pending).rejects.toThrow("account changed");
  } finally { close(); }
});

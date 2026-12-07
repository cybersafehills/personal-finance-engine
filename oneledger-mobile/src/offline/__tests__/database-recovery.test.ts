import { openUserDatabase } from "../expo-db";
const mockGetKey = jest.fn();
const mockDelete = jest.fn();
const mockNative = { getFirstAsync: jest.fn(), getAllAsync: jest.fn(), execAsync: jest.fn(), closeAsync: jest.fn() };
jest.mock("expo-crypto", () => ({ digestStringAsync: async () => "012345678901234567890123456789", CryptoDigestAlgorithm: { SHA256: "sha256" }, getRandomBytesAsync: async () => new Uint8Array(32) }));
jest.mock("expo-sqlite", () => ({ openDatabaseAsync: async () => mockNative, deleteDatabaseAsync: () => mockDelete() }));
jest.mock("@/lib/device-store", () => ({ deviceStore: { get: () => mockGetKey(), set: async () => {}, remove: async () => {} } }));
beforeEach(() => {
  mockGetKey.mockReset().mockResolvedValue("a".repeat(64)); mockDelete.mockReset();
  mockNative.getFirstAsync.mockReset().mockResolvedValue({ cipher_version: "4" });
  mockNative.getAllAsync.mockReset().mockRejectedValue(new Error("could not decrypt"));
  mockNative.execAsync.mockReset().mockResolvedValue(undefined); mockNative.closeAsync.mockReset().mockResolvedValue(undefined);
});
it("preserves the database and closes its handle after a decryption failure", async () => {
  await expect(openUserDatabase("user-1")).rejects.toMatchObject({ reason: "key_lost" });
  expect(mockDelete).not.toHaveBeenCalled();
  expect(mockNative.closeAsync).toHaveBeenCalled();
});
it("also preserves an existing file when a newly generated key cannot open it", async () => {
  mockGetKey.mockResolvedValue(null);
  await expect(openUserDatabase("user-1")).rejects.toMatchObject({ reason: "open_failed" });
  expect(mockDelete).not.toHaveBeenCalled();
});
it("remains online-only when encryption is absent, without deleting any database", async () => {
  mockNative.getFirstAsync.mockResolvedValue(null);
  await expect(openUserDatabase("user-1")).rejects.toMatchObject({ reason: "no_encryption" });
  expect(mockDelete).not.toHaveBeenCalled();
});

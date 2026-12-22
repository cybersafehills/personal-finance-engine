import { countUnsent, destroyUserDatabase, openUserDatabase } from "../expo-db";

// A stand-in phone: files, secure store, and SQLite's rule that an open file can't be deleted.
const mockFiles = new Map<string, { key: string | null; unsent: number }>();
const mockSecrets = new Map<string, string>();
const mockOpen = new Set<object>();
let mockDeleteFails = false;
jest.mock("expo-crypto", () => ({
  digestStringAsync: async (_a: string, v: string) => v.replace(/\W/g, "").padEnd(24, "0"),
  CryptoDigestAlgorithm: { SHA256: "sha256" },
  getRandomBytesAsync: async () => Uint8Array.from({ length: 32 }, () => Math.floor(Math.random() * 256)),
}));
jest.mock("@/lib/device-store", () => ({ deviceStore: {
  get: async (k: string) => mockSecrets.get(k) ?? null,
  set: async (k: string, v: string) => { mockSecrets.set(k, v); },
  remove: async (k: string) => { mockSecrets.delete(k); },
} }));
jest.mock("../migrations", () => ({ migrate: async () => undefined }));
jest.mock("expo-sqlite", () => ({
  openDatabaseAsync: async (name: string) => {
    const file = mockFiles.get(name) ?? { key: null, unsent: 0 };
    mockFiles.set(name, file);
    const db = {
      getFirstAsync: async () => ({ cipher_version: "4" }),
      execAsync: async (sql: string) => {
        const key = /PRAGMA key = "(.*)"/.exec(sql)?.[1];
        if (!key) return;
        file.key ??= key;
        if (file.key !== key) throw new Error("not a database");
      },
      getAllAsync: async (sql: string) => {
        if (!mockOpen.has(db)) throw new Error("closed");
        return sql.includes("FROM outbox") && file.unsent ? [{ state: "pending", n: file.unsent }] : [];
      },
      runAsync: async () => undefined,
      closeAsync: async () => { if (!mockOpen.delete(db)) throw new Error("already closed"); },
    };
    mockOpen.add(db);
    return db;
  },
  deleteDatabaseAsync: async (name: string) => {
    if (mockOpen.size > 0 || mockDeleteFails) throw new Error("database is open");
    if (!mockFiles.delete(name)) throw new Error(`Database '${name}' not found`);
  },
}));

beforeEach(() => { mockFiles.clear(); mockSecrets.clear(); mockOpen.clear(); mockDeleteFails = false; });
const onlyFile = () => [...mockFiles.values()][0];

it("removes the file and its key, even while the app still has it open", async () => {
  const handle = await openUserDatabase("u1");
  expect(await destroyUserDatabase("u1", 0)).toBe(true);
  expect(mockFiles.size).toBe(0);
  expect(mockSecrets.size).toBe(0);
  // The screen that had it open closes it again a moment later; that must be harmless.
  await expect(handle.close()).resolves.toBeUndefined();
});

it("keeps everything when more is waiting than the person agreed to lose", async () => {
  const handle = await openUserDatabase("u1");
  onlyFile().unsent = 3;
  expect(await countUnsent("u1")).toBe(3);
  await handle.close();
  expect(await destroyUserDatabase("u1", 2)).toBe(false);
  expect(await countUnsent("u1")).toBe(3);
  expect(await destroyUserDatabase("u1", 3)).toBe(true);
  expect(mockFiles.size).toBe(0);
});

it("removes one person's data only", async () => {
  await (await openUserDatabase("u1")).close();
  await (await openUserDatabase("u2")).close();
  await destroyUserDatabase("u1", Infinity);
  expect(mockFiles.size).toBe(1);
  await expect(openUserDatabase("u2")).resolves.toBeTruthy();
});

it("a file that can't be deleted loses its key, and is gone before that person starts again", async () => {
  await (await openUserDatabase("u1")).close();
  onlyFile().unsent = 1;
  mockDeleteFails = true;
  await destroyUserDatabase("u1", Infinity);
  expect([...mockSecrets.keys()].filter((k) => k.includes("offline.key"))).toEqual([]);
  mockDeleteFails = false;
  await openUserDatabase("u1");
  expect(await countUnsent("u1")).toBe(0);
});

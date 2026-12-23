// What a phone holds: the Keychain outlives the app, app storage does not.
const mockKeychain = new Map<string, string>();
const mockKv = new Map<string, string>();
let mockFiles: string[] = [];
let mockKvBroken: "no" | "throws" | "forgets" = "no";
jest.mock("@/lib/device-store", () => ({ deviceStore: {
  get: async (k: string) => mockKeychain.get(k) ?? null,
  set: async (k: string, v: string) => { mockKeychain.set(k, v); },
  remove: async (k: string) => { mockKeychain.delete(k); },
} }));
let mockOS = "ios";
jest.mock("react-native", () => ({ Platform: { get OS() { return mockOS; } } }));
jest.mock("@/offline/expo-db", () => ({ hasOfflineKey: async (id: string) => mockKeychain.has(`ol.offline.key.${id}`) }));
jest.mock("expo-sqlite/kv-store", () => ({ __esModule: true, default: {
  getItemSync: (k: string) => { if (mockKvBroken === "throws") throw new Error("disk"); return mockKv.get(k) ?? null; },
  setItemSync: (k: string, v: string) => { if (mockKvBroken === "no") mockKv.set(k, v); },
  getAllKeysSync: () => [...mockKv.keys()],
} }));
let mockSwitch = true;
jest.mock("../reinstall-switch", () => ({ get CLEAR_LEFTOVER_AFTER_REINSTALL() { return mockSwitch; } }));
jest.mock("expo-sqlite", () => ({ defaultDatabaseDirectory: "/app/Documents/SQLite" }));
jest.mock("expo-file-system", () => ({ Directory: class { exists = true; list = () => mockFiles.map((name) => ({ name })); } }));

const KEY = "sb-ref-auth-token";
/** A cold start: modules load afresh, then the auth client reads its session. */
async function launch(): Promise<string | null> {
  let read!: Promise<string | null>;
  jest.isolateModules(() => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { authStorage } = require("../stored-session") as typeof import("../stored-session");
    read = authStorage.getItem(KEY);
  });
  const value = await read;
  mockKv.set("ol.theme.v1", "system"); // what the running app saves at every launch
  return value;
}
const SESSION = JSON.stringify({ user: { id: "u1" } });
function signedIn(offlineKey = true) {
  mockKeychain.set(`${KEY}.n`, "1");
  mockKeychain.set(`${KEY}.0`, SESSION);
  if (offlineKey) mockKeychain.set("ol.offline.key.u1", "k");
}
function reinstall() { mockKv.clear(); mockFiles = []; }

beforeEach(() => { mockKeychain.clear(); reinstall(); mockKvBroken = "no"; mockOS = "ios"; mockSwitch = true; });

it("clears the last person's session on the first run after a reinstall, and only then", async () => {
  signedIn();
  reinstall();
  expect(await launch()).toBeNull();
  expect(mockKeychain.has(`${KEY}.n`)).toBe(false);
  signedIn();
  expect(await launch()).toBe(SESSION);
  expect(await launch()).toBe(SESSION);
});

it("keeps someone signed in when they update from build 3", async () => {
  mockKv.set("ol.theme.v1", "system");
  signedIn();
  expect(await launch()).toBe(SESSION);
  expect(await launch()).toBe(SESSION);
});

it("keeps someone signed in when they update from a build that saved only the offline database", async () => {
  mockFiles = ["ExpoSQLiteStorage", "ol-0123456789.db"];
  signedIn();
  expect(await launch()).toBe(SESSION);
});

it("keeps someone signed in when they update from a build that left nothing at all to go by", async () => {
  signedIn(false);
  expect(await launch()).toBe(SESSION);
  expect(await launch()).toBe(SESSION);
});

it.each(["throws", "forgets"] as const)("signs nobody out when app storage %s", async (how) => {
  mockKvBroken = how;
  signedIn();
  expect(await launch()).toBe(SESSION);
});

it("finishes the job when the first run stopped half way", async () => {
  signedIn();
  mockKv.set("ol.install.v1", "clearing");
  mockKv.set("ol.theme.v1", "system");
  expect(await launch()).toBeNull();
});

it("does nothing on Android, where secure storage goes with the app", async () => {
  mockOS = "android";
  signedIn();
  expect(await launch()).toBe(SESSION);
});

it("is switched off in this build: a reinstall keeps the session until the update has been tried on a phone", async () => {
  expect((jest.requireActual("../reinstall-switch") as { CLEAR_LEFTOVER_AFTER_REINSTALL: boolean }).CLEAR_LEFTOVER_AFTER_REINSTALL).toBe(false);
  mockSwitch = false;
  signedIn();
  reinstall();
  expect(await launch()).toBe(SESSION);
});

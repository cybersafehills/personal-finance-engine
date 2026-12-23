import { deviceStore } from "@/lib/device-store";
import { disablePush, enablePush, isPushEnabled, refreshPushRegistration, releasePushToken, shouldOfferPush, turnOffPush } from "../push";
import { flushPushRevocations } from "../push-revocation";

const mockGetPermissions = jest.fn();
const mockRequestPermissions = jest.fn();
const mockGetToken = jest.fn();
const mockRpc = jest.fn();
const mockGetSession = jest.fn();
const mockUnregister = jest.fn();
let mockBytes = 0;

jest.mock("@/lib/device-store", () => {
  const m = new Map<string, string>();
  return {
    deviceStore: {
      get: async (k: string) => m.get(k) ?? null,
      set: async (k: string, v: string) => { m.set(k, v); },
      remove: async (k: string) => { m.delete(k); },
    },
  };
});
jest.mock("@/lib/config", () => ({ isConfigured: true, config: { supabaseUrl: "https://db.test", supabaseAnonKey: "anon" } }));
jest.mock("expo-crypto", () => ({ getRandomBytes: (n: number) => new Uint8Array(n).fill(++mockBytes) }));
jest.mock("expo-device", () => ({ isDevice: true }));
jest.mock("expo-constants", () => ({ expoConfig: { extra: { eas: { projectId: "proj" } } }, easConfig: {} }));
jest.mock("expo-notifications", () => ({
  getPermissionsAsync: () => mockGetPermissions(),
  requestPermissionsAsync: () => mockRequestPermissions(),
  getExpoPushTokenAsync: (o: unknown) => mockGetToken(o),
  unregisterForNotificationsAsync: () => mockUnregister(),
  dismissAllNotificationsAsync: jest.fn(),
  setNotificationChannelAsync: jest.fn(),
  AndroidImportance: { DEFAULT: 3 },
}));
jest.mock("@/api/supabase", () => ({
  supabase: { rpc: (...a: unknown[]) => mockRpc(...a), auth: { getSession: () => mockGetSession() } },
}));


const A = "ExponentPushToken[aaaa]";
const B = "ExponentPushToken[bbbb]";
const mockFetch = jest.fn();
global.fetch = mockFetch as never;
const waiting = async () => JSON.parse((await deviceStore.get("push.revoke")) ?? "[]");
const sent = () => mockFetch.mock.calls.map(([url, init]) => ({ url, body: JSON.parse(init.body), headers: init.headers }));
async function turnOn(token = A) {
  mockGetToken.mockResolvedValue({ data: token });
  expect(await enablePush()).toEqual({ ok: true });
  return (await deviceStore.get("push.secret"))!;
}

beforeEach(async () => {
  [mockGetPermissions, mockRequestPermissions, mockGetToken, mockRpc, mockGetSession].forEach((m) => m.mockReset());
  mockGetPermissions.mockResolvedValue({ status: "granted" });
  mockRpc.mockResolvedValue({ error: null });
  mockGetSession.mockResolvedValue({ data: { session: { user: { id: "user-a" } } } });
  mockUnregister.mockReset().mockResolvedValue(undefined);
  mockFetch.mockReset().mockResolvedValue({ ok: true, status: 204 });
  for (const key of ["push.token", "push.owner", "push.secret", "push.revoke", "push.wanted.user-a", "push.wanted.user-b", "push.declined.user-a"]) await deviceStore.remove(key);
});

describe("push registration", () => {
  it("asks for permission only when enabling, then registers and records the owner", async () => {
    mockGetPermissions.mockResolvedValue({ status: "undetermined" });
    mockRequestPermissions.mockResolvedValue({ status: "granted" });
    mockGetToken.mockResolvedValue({ data: A });
    expect(await enablePush()).toEqual({ ok: true });
    expect(mockRequestPermissions).toHaveBeenCalledTimes(1);
    expect(mockRpc).toHaveBeenCalledWith("register_push_device", expect.objectContaining({ p_token: A }));
    expect(await deviceStore.get("push.owner")).toBe("user-a");
  });

  it("explains a blocked permission and registers nothing", async () => {
    mockGetPermissions.mockResolvedValue({ status: "denied" });
    mockRequestPermissions.mockResolvedValue({ status: "denied" });
    const result = await enablePush();
    expect(result.ok).toBe(false);
    expect(mockRpc).not.toHaveBeenCalled();
    expect(await deviceStore.get("push.token")).toBeNull();
  });

  it("shows alerts off when the phone's permission was withdrawn", async () => {
    await deviceStore.set("push.token", A);
    await deviceStore.set("push.owner", "user-a");
    expect(await isPushEnabled()).toBe(true);
    mockGetPermissions.mockResolvedValue({ status: "denied" });
    expect(await isPushEnabled()).toBe(false);
  });

  it("never turns alerts on for a different account than the one that opted in", async () => {
    await deviceStore.set("push.token", A);
    await deviceStore.set("push.owner", "user-a");
    mockGetSession.mockResolvedValue({ data: { session: { user: { id: "user-b" } } } });
    expect(await isPushEnabled()).toBe(false);
    mockGetToken.mockResolvedValue({ data: A });
    await refreshPushRegistration();
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it("silently refreshes for the owner and removes a rotated token", async () => {
    await deviceStore.set("push.token", A);
    await deviceStore.set("push.owner", "user-a");
    mockGetToken.mockResolvedValue({ data: B });
    await refreshPushRegistration();
    expect(mockRpc).toHaveBeenCalledWith("register_push_device", expect.objectContaining({ p_token: B }));
    // No secret was kept for A (earlier version), so the session removes it.
    expect(mockRpc).toHaveBeenCalledWith("unregister_push_device", { p_token: A });
    expect(await deviceStore.get("push.token")).toBe(B);
    expect(mockRequestPermissions).not.toHaveBeenCalled();
  });

  it.each([["turning alerts on", enablePush], ["the refresh at launch", refreshPushRegistration]])("registers nobody when another person signs in while %s waits for the token", async (_, start) => {
    await deviceStore.set("push.wanted.user-a", "1");
    mockGetToken.mockImplementation(async () => {
      mockGetSession.mockResolvedValue({ data: { session: { user: { id: "user-b" } } } });
      return { data: A };
    });
    await start();
    expect(mockGetToken).toHaveBeenCalled();
    expect(mockRpc).not.toHaveBeenCalled();
    expect(await deviceStore.get("push.token")).toBeNull();
    expect(await deviceStore.get("push.wanted.user-b")).toBeNull();
  });

  it("does not prompt or register on launch when alerts were never turned on", async () => {
    await refreshPushRegistration();
    expect(mockGetToken).not.toHaveBeenCalled();
    expect(mockRequestPermissions).not.toHaveBeenCalled();
  });

  it("forgets the token locally even when the server cannot be reached", async () => {
    await deviceStore.set("push.token", A);
    await deviceStore.set("push.owner", "user-a");
    mockRpc.mockRejectedValue(new Error("offline"));
    await disablePush();
    expect(await deviceStore.get("push.token")).toBeNull();
    expect(await deviceStore.get("push.owner")).toBeNull();
  });
});

describe("the choice survives signing out", () => {
  const signedInAs = (id: string) => mockGetSession.mockResolvedValue({ data: { session: { user: { id } } } });

  it("turns alerts back on when the same person signs in again, without asking", async () => {
    await turnOn();
    await disablePush();
    expect(await isPushEnabled()).toBe(false);
    mockRpc.mockClear();
    await refreshPushRegistration();
    expect(mockRpc).toHaveBeenCalledTimes(1);
    expect(mockRpc).toHaveBeenCalledWith("register_push_device", expect.objectContaining({ p_token: A }));
    expect(await isPushEnabled()).toBe(true);
    expect(mockRequestPermissions).not.toHaveBeenCalled();
  });

  it("does not turn them on for someone else, and still remembers the first person", async () => {
    await turnOn();
    await disablePush();
    mockRpc.mockClear();
    signedInAs("user-b");
    await refreshPushRegistration();
    expect(mockRpc).not.toHaveBeenCalled();
    signedInAs("user-a");
    await refreshPushRegistration();
    expect(await isPushEnabled()).toBe(true);
  });

  it("stays off after the person switched alerts off", async () => {
    await turnOn();
    await turnOffPush();
    mockRpc.mockClear();
    await refreshPushRegistration();
    expect(mockRpc).not.toHaveBeenCalled();
    expect(await isPushEnabled()).toBe(false);
  });

  it("stays off when the phone's permission was withdrawn meanwhile", async () => {
    await turnOn();
    await disablePush();
    mockRpc.mockClear();
    mockGetPermissions.mockResolvedValue({ status: "denied" });
    await refreshPushRegistration();
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it("someone who updates with alerts already on is remembered from the next launch", async () => {
    await deviceStore.set("push.token", A);
    await deviceStore.set("push.owner", "user-a");
    mockGetToken.mockResolvedValue({ data: A });
    await refreshPushRegistration();
    expect(await deviceStore.get("push.wanted.user-a")).toBe("1");
  });
});

it("gives up with a message when the token service never answers", async () => {
  jest.useFakeTimers();
  try {
    mockGetToken.mockReturnValue(new Promise(() => undefined));
    const result = enablePush();
    await jest.advanceTimersByTimeAsync(20_000);
    expect(await result).toEqual({ ok: false, message: "Couldn't turn notifications on. Try again." });
  } finally { jest.useRealTimers(); }
});

// D2: a signed-out phone must not keep the previous person's alerts.
describe("leaving an account", () => {
  it("removes the registration without a session, and stops delivery on the phone", async () => {
    const secret = await turnOn();
    expect(mockRpc).toHaveBeenCalledWith("register_push_device", { p_token: A, p_platform: "ios", p_revoke_secret: secret });
    expect(secret).toMatch(/^[0-9a-f]{64}$/);
    await disablePush();
    expect(mockUnregister).toHaveBeenCalled();
    expect(sent()).toEqual([{
      url: "https://db.test/rest/v1/rpc/revoke_push_device",
      body: { p_token: A, p_secret: secret },
      headers: { apikey: "anon", "Content-Type": "application/json" },
    }]);
    expect(await waiting()).toEqual([]);
  });

  it("offline: stops delivery at once, keeps the removal, and finishes it when back online", async () => {
    const secret = await turnOn();
    mockFetch.mockRejectedValue(new TypeError("Network request failed"));
    await disablePush();
    expect(mockUnregister).toHaveBeenCalled();
    expect(await deviceStore.get("push.token")).toBeNull();
    expect(await waiting()).toEqual([{ token: A, secret }]);
    // Still offline at the next launch: nothing is lost.
    await flushPushRevocations();
    expect(await waiting()).toHaveLength(1);
    mockFetch.mockResolvedValue({ ok: true, status: 204 });
    await flushPushRevocations();
    expect(await waiting()).toEqual([]);
  });

  it.each([404, 500, 503])("keeps the removal when the server answers %s", async (status) => {
    await turnOn();
    mockFetch.mockResolvedValue({ ok: false, status });
    await disablePush();
    expect(await waiting()).toHaveLength(1);
  });

  it("the next person's registration uses a new secret, so the old removal cannot touch it", async () => {
    const old = await turnOn();
    mockFetch.mockRejectedValue(new TypeError("Network request failed"));
    await releasePushToken();
    mockGetSession.mockResolvedValue({ data: { session: { user: { id: "user-b" } } } });
    const next = await turnOn();
    expect(next).not.toBe(old);
    expect(await waiting()).toEqual([{ token: A, secret: old }]);
    expect(await isPushEnabled()).toBe(true);
  });

  it("removes a registration whose answer was lost", async () => {
    mockGetToken.mockResolvedValue({ data: A });
    mockRpc.mockRejectedValue(new Error("timeout"));
    expect((await enablePush()).ok).toBe(false);
    expect(await waiting()).toEqual([{ token: A, secret: expect.stringMatching(/^[0-9a-f]{64}$/) }]);
    await flushPushRevocations();
    expect(await waiting()).toEqual([]);
  });

  it("never removes a registration that is still being made", async () => {
    mockGetToken.mockResolvedValue({ data: A });
    mockRpc.mockImplementation(async () => { await flushPushRevocations(); return { error: null }; });
    expect(await enablePush()).toEqual({ ok: true });
    expect(mockFetch).not.toHaveBeenCalled();
    expect(await waiting()).toEqual([]);
  });

  it("a rotated token is removed with its own secret", async () => {
    const old = await turnOn();
    mockGetToken.mockResolvedValue({ data: B });
    await refreshPushRegistration();
    expect(sent().map((r) => r.body)).toEqual([{ p_token: A, p_secret: old }]);
    expect(await deviceStore.get("push.token")).toBe(B);
  });

  it("does nothing on the server when alerts were never on", async () => {
    await disablePush();
    expect(mockFetch).not.toHaveBeenCalled();
    expect(mockRpc).not.toHaveBeenCalled();
  });
});

describe("asking on Home", () => {
  const fresh = { status: "undetermined", canAskAgain: true };

  it("asks someone who never chose, without prompting", async () => {
    mockGetPermissions.mockResolvedValue(fresh);
    expect(await shouldOfferPush()).toBe(true);
    expect(mockRequestPermissions).not.toHaveBeenCalled();
  });

  it("does not ask when alerts are on, or will come back after signing in", async () => {
    await turnOn();
    expect(await shouldOfferPush()).toBe(false);
    await disablePush();
    expect(await isPushEnabled()).toBe(false);
    expect(await shouldOfferPush()).toBe(false);
  });

  it("does not ask someone who turned alerts off", async () => {
    await turnOn();
    await turnOffPush();
    expect(await shouldOfferPush()).toBe(false);
  });

  it("does not ask when the phone would refuse without a question", async () => {
    mockGetPermissions.mockResolvedValue({ status: "denied", canAskAgain: false });
    expect(await shouldOfferPush()).toBe(false);
  });

  it("does not ask when signed out", async () => {
    mockGetPermissions.mockResolvedValue(fresh);
    mockGetSession.mockResolvedValue({ data: { session: null } });
    expect(await shouldOfferPush()).toBe(false);
  });
});

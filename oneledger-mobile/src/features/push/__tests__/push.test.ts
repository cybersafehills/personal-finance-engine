import { deviceStore } from "@/lib/device-store";
import { disablePush, enablePush, forgetLocalPushToken, isPushEnabled, refreshPushRegistration } from "../push";

const mockGetPermissions = jest.fn();
const mockRequestPermissions = jest.fn();
const mockGetToken = jest.fn();
const mockRpc = jest.fn();
const mockGetSession = jest.fn();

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
jest.mock("expo-device", () => ({ isDevice: true }));
jest.mock("expo-constants", () => ({ expoConfig: { extra: { eas: { projectId: "proj" } } }, easConfig: {} }));
jest.mock("expo-notifications", () => ({
  getPermissionsAsync: () => mockGetPermissions(),
  requestPermissionsAsync: () => mockRequestPermissions(),
  getExpoPushTokenAsync: (o: unknown) => mockGetToken(o),
  setNotificationChannelAsync: jest.fn(),
  AndroidImportance: { DEFAULT: 3 },
}));
jest.mock("@/api/supabase", () => ({
  supabase: { rpc: (...a: unknown[]) => mockRpc(...a), auth: { getSession: () => mockGetSession() } },
}));


const A = "ExponentPushToken[aaaa]";
const B = "ExponentPushToken[bbbb]";

beforeEach(async () => {
  [mockGetPermissions, mockRequestPermissions, mockGetToken, mockRpc, mockGetSession].forEach((m) => m.mockReset());
  mockGetPermissions.mockResolvedValue({ status: "granted" });
  mockRpc.mockResolvedValue({ error: null });
  mockGetSession.mockResolvedValue({ data: { session: { user: { id: "user-a" } } } });
  await forgetLocalPushToken();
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
    expect(mockRpc).toHaveBeenCalledWith("unregister_push_device", { p_token: A });
    expect(await deviceStore.get("push.token")).toBe(B);
    expect(mockRequestPermissions).not.toHaveBeenCalled();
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

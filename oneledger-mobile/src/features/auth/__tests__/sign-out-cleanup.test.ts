import { clearLocalUserState } from "../sign-out-cleanup";
import { deviceStore } from "@/lib/device-store";
import { saveCode, loadSavedCodes } from "@/features/pay/saved-codes";
import { setAfterSetupRoute, takeAfterSetupRoute } from "@/features/onboarding/after-setup";
import { receiveNativeAction, pendingNativeAction } from "@/features/native-actions/routes";
import { loadPendingCheck, savePendingCheck } from "@/features/ios-shortcuts/store";
import { loadDraft } from "@/features/growth/draft";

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
jest.mock("@/api/supabase", () => ({ supabase: null }));
const mockDisconnect = jest.fn();
jest.mock("@/features/capture/capture", () => ({ disconnectDevice: () => mockDisconnect() }));
jest.mock("expo-notifications", () => ({}));
jest.mock("expo-device", () => ({ isDevice: true }));
jest.mock("expo-constants", () => ({ expoConfig: {}, easConfig: {} }));

describe("clearLocalUserState", () => {
  it("forgets what the previous account left on this phone", async () => {
    await saveCode("Airtime", "*182*1#");
    await deviceStore.set("push.token", "ExponentPushToken[abc]");
    await deviceStore.set("push.owner", "user-a");
    await deviceStore.set("push.secret", "s");
    await deviceStore.set("growth.onboarding.draft", JSON.stringify({ v: 1, userId: "user-a" }));
    await savePendingCheck({ sessionId: "session-a", expiresAtIso: "2030-01-01T00:00:00Z" });
    setAfterSetupRoute("/connect");
    receiveNativeAction("/wallets");
    expect(pendingNativeAction()).toBe("/wallets");

    await clearLocalUserState();

    expect(await loadSavedCodes()).toEqual([]);
    expect(await deviceStore.get("push.token")).toBeNull();
    expect(await deviceStore.get("push.owner")).toBeNull();
    // Reached when the server ends the session, too: the removal is kept for later.
    expect(JSON.parse((await deviceStore.get("push.revoke"))!)).toEqual([{ token: "ExponentPushToken[abc]", secret: "s" }]);
    expect(await loadDraft()).toBeNull();
    expect(await loadPendingCheck()).toBeNull();
    expect(takeAfterSetupRoute()).toBeNull();
    expect(pendingNativeAction()).toBeNull();
  });

  it("disconnects Automatic Tracking, so the reader stops adding to the account that left", async () => {
    mockDisconnect.mockReset().mockResolvedValue(undefined);
    await clearLocalUserState();
    expect(mockDisconnect).toHaveBeenCalledTimes(1);
  });

  it("still clears the rest when the tracking engine fails", async () => {
    mockDisconnect.mockReset().mockRejectedValue(new Error("engine gone"));
    await saveCode("Airtime", "*182*1#");
    await expect(clearLocalUserState()).resolves.toBeUndefined();
    expect(await loadSavedCodes()).toEqual([]);
  });

  it("keeps device-level choices", async () => {
    await deviceStore.set("welcome.seen", "1");
    await clearLocalUserState();
    expect(await deviceStore.get("welcome.seen")).toBe("1");
  });
});

import { loadTrackingConsent, recordTrackingConsent, TRACKING_NOTICE_VERSION } from "../consent";
import { deviceStore } from "@/lib/device-store";

jest.mock("@/lib/device-store", () => {
  const m = new Map<string, string>();
  return {
    deviceStore: {
      get: jest.fn(async (k: string) => m.get(k) ?? null),
      set: jest.fn(async (k: string, v: string) => { m.set(k, v); }),
      remove: jest.fn(async (k: string) => { m.delete(k); }),
    },
  };
});

describe("tracking consent record", () => {
  it("keeps which notice was agreed to, in which language and when, per person", async () => {
    await recordTrackingConsent("user-a", "fr", new Date("2027-01-02T08:00:00Z"));
    expect(await loadTrackingConsent("user-a")).toEqual({
      version: TRACKING_NOTICE_VERSION,
      language: "fr",
      acceptedAt: "2027-01-02T08:00:00.000Z",
    });
    expect(await loadTrackingConsent("user-b")).toBeNull();
  });

  it("records nothing without a signed-in person", async () => {
    (deviceStore.set as jest.Mock).mockClear();
    await recordTrackingConsent(null, "en");
    expect(deviceStore.set).not.toHaveBeenCalled();
  });

  it("never blocks the person when the phone cannot store it", async () => {
    (deviceStore.set as jest.Mock).mockRejectedValueOnce(new Error("keystore locked"));
    await expect(recordTrackingConsent("user-c", "en")).resolves.toBeUndefined();
    expect(await loadTrackingConsent("user-c")).toBeNull();
  });

  it("ignores a damaged record", async () => {
    await deviceStore.set("capture.consent.user-d", "{not json");
    expect(await loadTrackingConsent("user-d")).toBeNull();
  });
});

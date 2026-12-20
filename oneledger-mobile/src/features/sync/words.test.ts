import { setLocale } from "@/i18n/store";
import { healthDetail } from "@/features/capture/health-display";
import { deriveSyncStatus } from "@/offline/status";

import { syncErrorText, syncStatusText } from "./words";

jest.mock("@/lib/device-store", () => ({ deviceStore: { get: async () => null, set: async () => undefined, remove: async () => undefined } }));

beforeEach(() => setLocale("fr", { persist: false }));
afterEach(() => setLocale("en", { persist: false }));

it("says the offline layer's and the engine's English sentences in French", () => {
  const summary = { pending: 2, inFlight: 0, retrying: 0, needsAttention: 0, conflicts: 0 };
  const offline = deriveSyncStatus({ available: true, online: false, syncing: false, summary, authNeeded: false });
  expect(syncStatusText(offline.label)).toBe("Hors ligne · 2 en attente");
  expect(syncStatusText("2 changes clash with an update made elsewhere. Nothing was overwritten.")).toMatch(/^2 modifications sont en conflit/);
  expect(syncStatusText("Something new.")).toBe("Something new.");
  expect(syncErrorText("invalid_amount")).toBe("Le serveur a refusé les informations de cette saisie.");
  expect(healthDetail("1 message(s) waiting to sync — usually clears on its own.")).toMatch(/^1 message en attente/);
});

import { render, screen, waitFor } from "@testing-library/react-native";

import { LockScreen } from "@/features/lock/LockScreen";
import { resetLocaleForTests, setLocale } from "@/i18n";
import { describeFreshness } from "@/offline/balance";
import { describeUnavailable } from "@/offline/diagnostics";
import { deriveSyncStatus, explainError } from "@/offline/status";
import { ThemeProvider } from "@/theme/ThemeProvider";

// The lock screen and the offline status in French.
jest.mock("@/features/lock/LockProvider", () => ({ useLock: () => ({ unlock: async () => false, available: true }) }));
jest.mock("@/features/auth/SessionProvider", () => ({ useSession: () => ({ signOut: jest.fn() }) }));

const none = { pending: 0, inFlight: 0, retrying: 0, needsAttention: 0, conflicts: 0 };
const base = { available: true, online: true, syncing: false, summary: none, authNeeded: false };

beforeEach(() => setLocale("fr", { persist: false }));
afterEach(() => resetLocaleForTests());

it("draws the lock screen in French", async () => {
  await render(<ThemeProvider><LockScreen mode="locked" /></ThemeProvider>);
  expect(screen.getByText("OneLedger est verrouillé")).toBeTruthy();
  expect(await screen.findByText("Impossible de confirmer votre identité. Réessayez.")).toBeTruthy();
  expect(screen.getByText("Déverrouiller")).toBeTruthy();
  await waitFor(() => expect(screen.getByLabelText("Se déconnecter")).toBeTruthy());
});

it("says the sync status, its reasons and freshness in French", () => {
  expect(deriveSyncStatus(base).label).toBe("À jour");
  const offline = deriveSyncStatus({ ...base, online: false, summary: { ...none, pending: 2 } });
  expect(offline.label).toBe("Hors ligne · 2 en attente");
  expect(offline.detail).not.toMatch(/Saved on this device/);
  expect(deriveSyncStatus({ ...base, summary: { ...none, conflicts: 1 } }).detail).toMatch(/^1 modification/);
  expect(explainError("invalid_amount")).toBe("Le serveur a refusé les informations de cette saisie.");
  expect(describeUnavailable("key_lost").detail).not.toMatch(/Offline storage/);
  expect(describeFreshness({ lastSyncedAtIso: null, unsyncedCount: 0, nowMs: 0 }).label).toBe("Pas encore synchronisé sur cet appareil");
});

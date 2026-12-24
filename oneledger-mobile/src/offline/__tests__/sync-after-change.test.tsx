import { act, renderHook, waitFor } from "@testing-library/react-native";

import { OfflineProvider } from "@/offline/OfflineProvider";
import { useOffline } from "@/offline/offline-context";

const mockRunSync = jest.fn();
jest.mock("expo-network", () => ({ addNetworkStateListener: () => ({ remove: () => {} }), getNetworkStateAsync: async () => ({ isConnected: true }) }));
jest.mock("@/lib/config", () => ({ config: { supabaseUrl: "https://db.test" } }));
jest.mock("@/i18n", () => ({ ...jest.requireActual("@/i18n"), useLocale: () => "en" }));
const mockSession = { session: { user: { id: "u1" } }, mfaRequired: false };
jest.mock("@/features/auth/SessionProvider", () => ({ useSession: () => mockSession }));
jest.mock("@/features/ussd/queries", () => ({ syncServiceDirectory: async () => {} }));
jest.mock("@/offline/expo-db", () => ({ OfflineUnavailableError: class extends Error {}, openUserDatabase: async () => ({ db: {}, close: async () => {} }) }));
jest.mock("@/offline/local-store", () => ({ getCursor: async () => ({ complete: true, lastSyncedAt: null }) }));
jest.mock("@/offline/outbox", () => ({ retryHeld: async () => {}, summarizeOutbox: async () => ({ pending: 0, inFlight: 0, retrying: 0, needsAttention: 0, conflicts: 0 }) }));
jest.mock("@/offline/transport", () => ({ supabaseTransport: {} }));
jest.mock("@/offline/sync-engine", () => ({ TX_STREAM: "transactions", runSync: () => mockRunSync() }));

it("syncs again after a sync that was already running when the server announced a change", async () => {
  const finish: (() => void)[] = [];
  mockRunSync.mockImplementation(() => new Promise((resolve) => finish.push(() => resolve({ stoppedFor: null }))));
  const { result } = await renderHook(() => useOffline(), { wrapper: OfflineProvider });
  await waitFor(() => expect(result.current.available).toBe(true));

  await act(async () => { void result.current.syncNow(); });
  expect(mockRunSync).toHaveBeenCalledTimes(1);
  let done = false;
  await act(async () => { void result.current.syncAfterChange().then(() => { done = true; }); });
  expect(mockRunSync).toHaveBeenCalledTimes(1);

  await act(async () => { finish[0](); });
  await waitFor(() => expect(mockRunSync).toHaveBeenCalledTimes(2));
  expect(done).toBe(false);
  await act(async () => { finish[1](); });
  await waitFor(() => expect(done).toBe(true));
});

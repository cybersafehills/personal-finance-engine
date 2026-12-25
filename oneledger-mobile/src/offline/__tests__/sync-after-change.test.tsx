import { act, renderHook, waitFor } from "@testing-library/react-native";
import { AppState, type AppStateStatus } from "react-native";

import { OfflineProvider } from "@/offline/OfflineProvider";
import { useOffline } from "@/offline/offline-context";

const mockRunSync = jest.fn();
const mockNet: { emit: (s: { isConnected: boolean }) => void } = { emit: () => {} };

beforeEach(() => mockRunSync.mockReset());
jest.mock("expo-network", () => ({ addNetworkStateListener: (cb: (s: { isConnected: boolean }) => void) => { mockNet.emit = cb; return { remove: () => {} }; }, getNetworkStateAsync: async () => ({ isConnected: true }) }));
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

describe("when it syncs on its own", () => {
  let app: (state: AppStateStatus) => void;
  let spy: jest.SpyInstance;
  beforeEach(() => {
    const listeners = new Set<(s: AppStateStatus) => void>();
    spy = jest.spyOn(AppState, "addEventListener").mockImplementation((_type, cb) => {
      listeners.add(cb as never);
      return { remove: () => void listeners.delete(cb as never) } as never;
    });
    app = (state) => [...listeners].forEach((l) => l(state));
    mockRunSync.mockResolvedValue({ stoppedFor: null });
  });
  afterEach(() => spy.mockRestore());
  const open = async () => {
    const { result } = await renderHook(() => useOffline(), { wrapper: OfflineProvider });
    await waitFor(() => expect(result.current.available).toBe(true));
    await act(async () => { await Promise.resolve(); });
    mockRunSync.mockClear();
    return result;
  };

  it("syncs on coming back from the background, not after Face ID or Control Centre", async () => {
    await open();
    await act(async () => { app("inactive"); app("active"); });
    expect(mockRunSync).not.toHaveBeenCalled();
    await act(async () => { app("inactive"); app("background"); app("active"); });
    expect(mockRunSync).toHaveBeenCalledTimes(1);
  });

  it("syncs when a lost connection returns, not on every signal change", async () => {
    await open();
    await act(async () => { mockNet.emit({ isConnected: true }); mockNet.emit({ isConnected: true }); });
    expect(mockRunSync).not.toHaveBeenCalled();
    await act(async () => { mockNet.emit({ isConnected: false }); mockNet.emit({ isConnected: true }); });
    expect(mockRunSync).toHaveBeenCalledTimes(1);
  });

  it("never says it is syncing during a quiet check", async () => {
    const result = await open();
    const before = result.current.status;
    let finish = () => {};
    mockRunSync.mockImplementation(() => new Promise((resolve) => { finish = () => resolve({ stoppedFor: "error" }); }));
    await act(async () => { void result.current.syncAfterChange(true); });
    expect(mockRunSync).toHaveBeenCalledTimes(1);
    expect(result.current.status).toEqual(before);
    await act(async () => finish());
    expect(result.current.status).toEqual(before);
    // The same run asked for by the person does show.
    await act(async () => { void result.current.syncNow(); });
    expect(result.current.status.kind).toBe("syncing");
    await act(async () => finish());
  });
});

import { act, render } from "@testing-library/react-native";
import { useEffect } from "react";

import { supabase } from "@/api/supabase";

import { SessionProvider, useSession } from "../SessionProvider";
import { OFFLINE_START_WAIT_MS } from "../stored-session";

// The real auth client over a stand-in Keychain, network and clock.
const mockKeychain = new Map<string, string>();
jest.mock("@/lib/device-store", () => ({ deviceStore: {
  get: async (k: string) => mockKeychain.get(k) ?? null,
  set: async (k: string, v: string) => { mockKeychain.set(k, v); },
  remove: async (k: string) => { mockKeychain.delete(k); },
} }));
jest.mock("@/lib/config", () => ({ config: { apiBaseUrl: "https://app.example.test", supabaseUrl: "https://ref.example.test", supabaseAnonKey: "anon" }, isConfigured: true }));
jest.mock("@/api/mobile-api", () => ({ signInWithPassword: jest.fn() }));
jest.mock("@/features/push/push", () => ({ disablePush: async () => undefined, releasePushToken: async () => undefined, clearShownNotifications: async () => undefined }));

const KEY = "sb-ref-auth-token";
const NOW = 1_800_000_000_000;
const b64 = (v: object) => Buffer.from(JSON.stringify(v)).toString("base64url");
const jwt = (aal: string, exp: number) => `${b64({ alg: "HS256" })}.${b64({ sub: "u1", aal, exp })}.sig`;
const session = (aal = "aal1", factors: object[] = [], exp = NOW / 1000 - 3600) => ({
  access_token: jwt(aal, exp), refresh_token: `r1-${launches}`, token_type: "bearer", expires_in: 3600, expires_at: exp,
  user: { id: "u1", email: "me@example.com", factors },
});
function store(value: object) {
  mockKeychain.set(`${KEY}.n`, "1");
  mockKeychain.set(`${KEY}.0`, JSON.stringify(value));
}
// The client remembers a failed token for a while, and here one client serves every test.
let launches = 0;
const kept = () => mockKeychain.has(`${KEY}.n`);
const reply = (status: number, body: string, type = "application/json") => new Response(body, { status, headers: { "content-type": type } });

const network = jest.fn<Promise<Response>, unknown[]>();
const realFetch = global.fetch;
let ctx: ReturnType<typeof useSession>;
const publish = (v: typeof ctx) => { ctx = v; };
function Probe() { const v = useSession(); useEffect(() => publish(v)); return null; }
const start = () => render(<SessionProvider><Probe /></SessionProvider>);
const pass = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });

beforeEach(() => {
  jest.spyOn(console, "warn").mockImplementation(() => undefined);
  jest.useFakeTimers({ now: NOW });
  launches += 1;
  mockKeychain.clear();
  network.mockReset().mockRejectedValue(new TypeError("Network request failed"));
  global.fetch = network as unknown as typeof fetch;
});
afterEach(async () => {
  await pass(60_000);
  jest.useRealTimers();
  global.fetch = realFetch;
  jest.restoreAllMocks();
});

test("offline with an expired token: stays signed in, after a short wait", async () => {
  store(session());
  await start();
  await pass(OFFLINE_START_WAIT_MS);
  expect(ctx).toMatchObject({ loading: false, startupError: null, openedOffline: true, mfaRequired: false });
  expect(ctx.session?.user.id).toBe("u1");
  // The client gives up on its own first look later on. That is not a sign-out.
  await pass(60_000);
  expect(ctx.session?.user.id).toBe("u1");
  expect(kept()).toBe(true);
});

test("offline, someone who owes a second factor is still asked for it", async () => {
  store(session("aal1", [{ id: "f", status: "verified" }]));
  await start();
  await pass(OFFLINE_START_WAIT_MS);
  expect(ctx).toMatchObject({ mfaRequired: true });
});

test("stays closed when the stored level can't be read", async () => {
  store({ ...session(), access_token: "a.b.c" });
  await start();
  await pass(OFFLINE_START_WAIT_MS);
  expect(ctx.session).toBeNull();
  expect(ctx.startupError).toBeTruthy();
});

test("a real refusal signs out, with no error screen", async () => {
  store(session());
  network.mockImplementation(async () => reply(400, '{"error_code":"refresh_token_not_found","msg":"Invalid Refresh Token"}'));
  await start();
  await pass(100);
  expect(ctx).toMatchObject({ loading: false, session: null, startupError: null });
  expect(kept()).toBe(false);
});

test("a session the server ended while the app was closed leaves nothing of that person behind", async () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const tidy = jest.spyOn(require("../offline-data") as typeof import("../offline-data"), "removeAfterServerSignOut").mockResolvedValue(undefined);
  store(session());
  network.mockImplementation(async () => reply(400, '{"error_code":"refresh_token_not_found","msg":"Invalid Refresh Token"}'));
  await start();
  await pass(100);
  expect(ctx.session).toBeNull();
  expect(tidy.mock.calls).toEqual([["u1"]]);
});

test.each([[429, '{"msg":"slow down"}', "application/json"], [403, "<html>Wi-Fi sign-in</html>", "text/html"]])(
  "a %s that isn't a refusal keeps the person signed in", async (status, body, type) => {
    store(session());
    network.mockImplementation(async () => reply(status, body, type));
    await start();
    await pass(OFFLINE_START_WAIT_MS);
    expect(ctx.session?.user.id).toBe("u1");
    await pass(60_000);
    expect(kept()).toBe(true);
  });

test("once back online the session refreshes by itself; a refusal after that signs out", async () => {
  store(session());
  await start();
  await pass(OFFLINE_START_WAIT_MS);
  const fresh = { ...session("aal1", [], NOW / 1000 + 7200), refresh_token: "r2" };
  network.mockImplementation(async () => reply(200, JSON.stringify(fresh)));
  await act(async () => { await supabase!.auth.startAutoRefresh(); });
  await pass(120_000);
  expect(ctx.session?.refresh_token).toBe("r2");
  expect(ctx.openedOffline).toBe(false);
  network.mockImplementation(async () => reply(400, '{"error_code":"refresh_token_not_found","msg":"Invalid Refresh Token"}'));
  await pass(7_300_000);
  expect(ctx.session).toBeNull();
  await act(async () => { await supabase!.auth.stopAutoRefresh(); });
});

test("signing out offline is final: nothing is left to sign back in with", async () => {
  store(session());
  await start();
  await pass(OFFLINE_START_WAIT_MS);
  await act(async () => { const done = ctx.signOut(); await jest.advanceTimersByTimeAsync(30_000); await done; });
  expect(ctx.session).toBeNull();
  expect(kept()).toBe(false);
});

import { act, renderHook } from "@testing-library/react-native";

import { clearQueryCache } from "../query-cache";
import { useQuery } from "../useQuery";

const mockSpace = { activeId: "one" };
let mockUser: string | null = "u1";
jest.mock("@/features/spaces/ActiveSpaceProvider", () => ({ useActiveSpace: () => mockSpace }));
jest.mock("@/features/auth/SessionProvider", () => ({ useSessionUserId: () => mockUser }));
jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));

function deferred<T>() { let resolve!: (value: T) => void; const promise = new Promise<T>((r) => { resolve = r; }); return { promise, resolve }; }
const answers = (value: string) => () => Promise.resolve(value);
const OLD = answers("old");
const X = answers("x");
const S1 = answers("space one");
const U1 = answers("u1 data");
const V = answers("v");
const never = () => new Promise<string>(() => {});
const settle = () => act(async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); });
beforeEach(() => { mockSpace.activeId = "one"; mockUser = "u1"; });

it("draws the last result on the first frame of a repeat visit, then refreshes quietly", async () => {
  const first = await renderHook(() => useQuery(OLD, { cacheKey: "k" }));
  await settle();
  expect(first.result.current.data).toBe("old");
  await first.unmount();

  const next = deferred<string>();
  const slow = () => next.promise;
  const { result } = await renderHook(() => useQuery(slow, { cacheKey: "k" }));
  expect(result.current.data).toBe("old");
  expect(result.current.loading).toBe(false);
  await settle();
  next.resolve("new");
  await settle();
  expect(result.current.data).toBe("new");
});

it("does not cache without a key", async () => {
  const a = await renderHook(() => useQuery(X));
  await settle();
  await a.unmount();
  const { result } = await renderHook(() => useQuery(never));
  expect(result.current.data).toBeNull();
  expect(result.current.loading).toBe(true);
});

it("never shows one Space's answer in another", async () => {
  const a = await renderHook(() => useQuery(S1, { cacheKey: "k" }));
  await settle();
  expect(a.result.current.data).toBe("space one");
  await a.unmount();
  mockSpace.activeId = "two";
  const { result } = await renderHook(() => useQuery(never, { cacheKey: "k" }));
  expect(result.current.data).toBeNull();
  expect(result.current.loading).toBe(true);
});

it("never shows one user's answer to another, and drops everything when the user changes", async () => {
  const a = await renderHook(() => useQuery(U1, { cacheKey: "k" }));
  await settle();
  await a.unmount();
  mockUser = null; // signed out
  const out = await renderHook(() => useQuery(never, { cacheKey: "k" }));
  expect(out.result.current.data).toBeNull();
  await out.unmount();
  mockUser = "u1"; // same user signs back in: the earlier answer was cleared with the sign-out
  const back = await renderHook(() => useQuery(never, { cacheKey: "k" }));
  expect(back.result.current.data).toBeNull();
});

it("can be cleared explicitly", async () => {
  const a = await renderHook(() => useQuery(V, "named"));
  await settle();
  await a.unmount();
  clearQueryCache();
  const { result } = await renderHook(() => useQuery(never, "named"));
  expect(result.current.data).toBeNull();
});

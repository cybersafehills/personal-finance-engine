import { act, renderHook } from "@testing-library/react-native";

import { hydrateMoreFlags, rememberMoreFlags, resetMoreFlagsCache, useMoreFlags, useMoreFlagsState } from "../flags-cache";

let mockFlags: unknown = null;
let mockLoading = false;
jest.mock("@/api/mobile-api", () => ({ fetchMoreFlags: () => new Promise(() => {}) }));
jest.mock("@/features/spaces/ActiveSpaceProvider", () => ({ useActiveSpace: () => ({ activeId: "w1" }) }));
jest.mock("@/lib/device-store", () => ({ deviceStore: { get: async () => null, set: async () => {} } }));
jest.mock("@/hooks/useQuery", () => ({ useQuery: () => ({ data: mockFlags, loading: mockLoading }) }));

beforeEach(() => { resetMoreFlagsCache(); mockFlags = null; mockLoading = false; });

it("draws with the remembered flags before the fresh answer arrives", async () => {
  rememberMoreFlags("w1", { bills: true });
  const { result } = await renderHook(() => useMoreFlags());
  expect(result.current).toEqual({ bills: true });
});

it("is empty for a Space nothing is known about, and prefers a fresh answer", async () => {
  const { result, rerender } = await renderHook(() => useMoreFlags());
  expect(result.current).toBeNull();
  mockFlags = { bills: false };
  await act(async () => { rerender({}); });
  expect(result.current).toEqual({ bills: false });
});

it("is not ready while nothing is known and the first answer is pending, so screens draw a placeholder", async () => {
  mockLoading = true;
  const { result } = await renderHook(() => useMoreFlagsState());
  expect(result.current.flags).toBeNull();
  expect(result.current.ready).toBe(false);
});

it("is ready at once when flags were remembered", async () => {
  rememberMoreFlags("w1", { bills: true });
  const { result } = await renderHook(() => useMoreFlagsState());
  expect(result.current.ready).toBe(true);
});

it("hydrates once, however many callers ask", async () => {
  expect(hydrateMoreFlags()).toBe(hydrateMoreFlags());
  await hydrateMoreFlags();
});

import { act, renderHook, waitFor } from "@testing-library/react-native";
import { useQuery } from "../useQuery";

let mockFocused = true;
jest.mock("@/features/spaces/ActiveSpaceProvider", () => ({ useActiveSpace: () => ({ activeId: "one" }) }));
jest.mock("expo-router", () => ({
  // Cold-start navigation can already be focused before a focus callback is delivered.
  useFocusEffect: () => {},
  useIsFocused: () => mockFocused,
}));

beforeEach(() => { mockFocused = true; });

it("loads an initially focused screen without requiring another navigation event", async () => {
  const load = jest.fn().mockResolvedValue("ready");
  const { result } = await renderHook(() => useQuery(load));
  await waitFor(() => expect(result.current.data).toBe("ready"));
  expect(result.current.loading).toBe(false);
  expect(load).toHaveBeenCalledTimes(1);
});

it("waits for focus, ignores a read completed after blur, and reloads on return", async () => {
  mockFocused = false;
  let finish!: (value: string) => void;
  const load = jest.fn().mockImplementationOnce(() => new Promise<string>(resolve => { finish = resolve; })).mockResolvedValue("fresh");
  const { result, rerender } = await renderHook(() => useQuery(load));
  expect(load).not.toHaveBeenCalled();
  mockFocused = true;
  await rerender({});
  expect(load).toHaveBeenCalledTimes(1);
  mockFocused = false;
  await rerender({});
  await act(async () => { finish("stale"); });
  expect(result.current.data).toBeNull();
  mockFocused = true;
  await rerender({});
  await waitFor(() => expect(result.current.data).toBe("fresh"));
  expect(result.current.loading).toBe(false);
  expect(load).toHaveBeenCalledTimes(2);
});

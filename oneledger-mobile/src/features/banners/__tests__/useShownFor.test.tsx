import { act, render } from "@testing-library/react-native";

import { useShownFor } from "../useShownFor";

const mockStore = new Map<string, string>();
jest.mock("@/features/auth/SessionProvider", () => ({ useSession: () => ({ session: { user: { id: "u1" } } }) }));
jest.mock("@/lib/device-store", () => ({
  deviceStore: { get: async (k: string) => mockStore.get(k) ?? null, set: async (k: string, v: string) => { mockStore.set(k, v); } },
}));

const onEnd = jest.fn();
function Banner({ visible }: { visible: boolean }) {
  useShownFor("steps", 60_000, visible, onEnd);
  return null;
}
const wait = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });

beforeEach(() => { jest.useFakeTimers(); mockStore.clear(); onEnd.mockReset(); });
afterEach(() => jest.useRealTimers());

it("closes the banner after one minute on screen", async () => {
  await render(<Banner visible />);
  await wait(59_900);
  expect(onEnd).not.toHaveBeenCalled();
  await wait(200);
  expect(onEnd).toHaveBeenCalledTimes(1);
});

it("stops counting while it is covered, and goes on where it left off after the app is reopened", async () => {
  const first = await render(<Banner visible />);
  await wait(40_000);
  await first.rerender(<Banner visible={false} />);
  await wait(300_000);
  expect(onEnd).not.toHaveBeenCalled();
  await first.unmount();
  await render(<Banner visible />);
  await wait(19_000);
  expect(onEnd).not.toHaveBeenCalled();
  await wait(1_100);
  expect(onEnd).toHaveBeenCalledTimes(1);
});

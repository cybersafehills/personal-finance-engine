import { act, render, screen } from "@testing-library/react-native";
import { Text } from "react-native";
import { ActiveSpaceProvider, useActiveSpace } from "../ActiveSpaceProvider";
const mockUser = { id: "user-one" };
const mockGetSpaces = jest.fn();
const mockGet = jest.fn();
let mockMfaRequired = false;
jest.mock("@/features/auth/SessionProvider", () => ({ useSession: () => ({ session: { user: mockUser }, mfaRequired: mockMfaRequired }) }));
let mockNetwork: ((state: { isConnected: boolean }) => void) | null = null;
const mockNetworkRemove = jest.fn();
jest.mock("expo-network", () => ({ addNetworkStateListener: (listener: typeof mockNetwork) => { mockNetwork = listener; return { remove: mockNetworkRemove }; } }));
jest.mock("../queries", () => ({ getSpaces: () => mockGetSpaces() }));
jest.mock("@/lib/device-store", () => ({ deviceStore: { get: (key: string) => mockGet(key), set: jest.fn().mockResolvedValue(undefined) } }));
function Probe() { const { activeId } = useActiveSpace(); return <Text>{activeId ?? "pending"}</Text>; }
it("restores only the current user's saved scope before network validation, then applies revoked membership", async () => {
  const personal = { id: "personal", name: "Personal", kind: "personal", role: "owner" };
  const household = { id: "household", name: "Family", kind: "household", role: "member" };
  mockGet.mockImplementation(async key => key === "ol.spaces.v1.user-one" ? JSON.stringify([personal, household]) : key === "oneledger.activeSpace.user-one" ? "household" : null);
  let finish!: (value: unknown) => void;
  mockGetSpaces.mockReturnValue(new Promise(r => { finish = r; }));
  await render(<ActiveSpaceProvider><Probe/></ActiveSpaceProvider>);
  expect(await screen.findByText("household")).toBeTruthy();
  expect(mockGet).toHaveBeenCalledWith("ol.spaces.v1.user-one");
  await act(async () => { finish([personal]); });
  expect(await screen.findByText("personal")).toBeTruthy();
});
it("reads no Spaces until the two-step code has been entered", async () => {
  mockGetSpaces.mockReset().mockResolvedValue([]);
  mockGet.mockReset().mockResolvedValue(null);
  mockMfaRequired = true;
  const view = await render(<ActiveSpaceProvider><Probe/></ActiveSpaceProvider>);
  await act(async () => {});
  expect(mockGetSpaces).not.toHaveBeenCalled();
  mockMfaRequired = false;
  await view.rerender(<ActiveSpaceProvider><Probe/></ActiveSpaceProvider>);
  await act(async () => {});
  expect(mockGetSpaces).toHaveBeenCalledTimes(1);
});

describe("when the first read fails and nothing is saved", () => {
  const personal = { id: "personal", name: "Personal", kind: "personal", role: "owner" };
  beforeEach(() => {
    jest.useFakeTimers();
    mockNetwork = null;
    mockNetworkRemove.mockReset();
    mockGet.mockReset().mockResolvedValue(null);
  });
  afterEach(() => jest.useRealTimers());

  it("tries again by itself, then stops once the Spaces are known", async () => {
    mockGetSpaces.mockReset().mockRejectedValueOnce(new Error("JWT issued at future")).mockRejectedValueOnce(new Error("offline")).mockResolvedValue([personal]);
    await render(<ActiveSpaceProvider><Probe/></ActiveSpaceProvider>);
    await act(async () => {});
    expect(screen.getByText("pending")).toBeTruthy();
    await act(async () => { await jest.advanceTimersByTimeAsync(1_000); });
    expect(screen.getByText("pending")).toBeTruthy();
    await act(async () => { await jest.advanceTimersByTimeAsync(3_000); });
    expect(screen.getByText("personal")).toBeTruthy();
    expect(mockNetworkRemove).toHaveBeenCalledTimes(1);
    await act(async () => { await jest.advanceTimersByTimeAsync(120_000); });
    expect(mockGetSpaces).toHaveBeenCalledTimes(3);
  });

  it("tries at once when the connection comes back", async () => {
    mockGetSpaces.mockReset().mockRejectedValueOnce(new Error("offline")).mockResolvedValue([personal]);
    await render(<ActiveSpaceProvider><Probe/></ActiveSpaceProvider>);
    await act(async () => {});
    await act(async () => { mockNetwork?.({ isConnected: true }); });
    expect(screen.getByText("personal")).toBeTruthy();
  });

  it("does not ask again after an empty list, and stops when it goes away", async () => {
    mockGetSpaces.mockReset().mockResolvedValue([]);
    const empty = await render(<ActiveSpaceProvider><Probe/></ActiveSpaceProvider>);
    await act(async () => { await jest.advanceTimersByTimeAsync(120_000); });
    expect(mockGetSpaces).toHaveBeenCalledTimes(1);
    await empty.unmount();

    mockGetSpaces.mockReset().mockRejectedValue(new Error("offline"));
    const failing = await render(<ActiveSpaceProvider><Probe/></ActiveSpaceProvider>);
    await act(async () => {});
    await failing.unmount();
    await act(async () => { await jest.advanceTimersByTimeAsync(120_000); });
    expect(mockGetSpaces).toHaveBeenCalledTimes(1);
  });
});

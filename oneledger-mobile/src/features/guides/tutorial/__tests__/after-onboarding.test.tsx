// Automatic Tracking finished inside onboarding: Home must not ask for it again, not even while it checks.
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { AccessibilityInfo } from "react-native";

import { GuidesProvider } from "@/features/guides/GuidesProvider";
import { useGuides } from "@/features/guides/context";
import { saveIosDeviceCredentialId, saveIosSetupDone } from "@/features/ios-shortcuts/store";
import { TrackingSetupStep } from "@/features/journey/TrackingStep";
import en from "@/i18n/messages/en";
import { resetRouterMock } from "@/test/router-mock";

import { RecordingCard } from "../RecordingCard";
import { useRecordingTutorial, type RecordingTutorial } from "../useRecordingTutorial";

const mockStore = new Map<string, string>();
const mockDevice = jest.fn();
jest.mock("expo-router", () => ({ ...jest.requireActual("@/test/router-mock"), usePathname: () => "/" }));
jest.mock("@/features/auth/SessionProvider", () => ({ useSessionUserId: () => "u1", useSession: () => ({ session: { user: { id: "u1", created_at: new Date().toISOString() } } }) }));
jest.mock("@/features/lock/LockProvider", () => ({ useLock: () => ({ locked: false, obscured: false }) }));
jest.mock("@/features/spaces/ActiveSpaceProvider", () => ({ useActiveSpace: () => ({ activeId: "s1", spaces: [] }) }));
jest.mock("@/lib/device-store", () => ({ deviceStore: { get: async (k: string) => mockStore.get(k) ?? null, set: async (k: string, v: string) => { mockStore.set(k, v); }, remove: async (k: string) => { mockStore.delete(k); } } }));
jest.mock("@/features/capture/capture", () => ({ captureSupported: false, getCaptureHealth: jest.fn() }));
jest.mock("@/features/pairing/pairing", () => ({ getDeviceStatus: () => mockDevice(), getShortcutDeliveryStatus: async () => null }));
jest.mock("@/app/(app)/shortcuts", () => { const { Text } = jest.requireActual("react-native"); return { __esModule: true, default: () => <Text>the iPhone setup</Text> }; });
jest.mock("@/app/(app)/connect", () => ({ __esModule: true, default: () => null }));

let tutorial: RecordingTutorial, ready = false;
const seen: (string | null)[] = [];
function Home() {
  const shown = useRecordingTutorial();
  // eslint-disable-next-line react-hooks/globals -- every render is recorded, so a flash cannot hide
  tutorial = shown; ready = !!useGuides()?.ready; seen.push(shown.stage);
  return <RecordingCard tutorial={shown} gutter={20} />;
}
const settle = () => act(async () => { await new Promise((done) => setTimeout(done, 50)); });
async function onboarding(finish: boolean) {
  const view = await render(<TrackingSetupStep onBack={() => {}} onDone={() => {}} />);
  await settle(); // Reads "nothing connected yet", and remembers it.
  mockDevice.mockResolvedValue({ status: "active" });
  await act(async () => { await saveIosDeviceCredentialId("device"); });
  if (finish) {
    await act(async () => { await saveIosSetupDone("device"); });
    await fireEvent.press(await screen.findByRole("button", { name: en.common.continue }));
  }
  await view.unmount();
}
const home = async () => { await render(<GuidesProvider><Home /></GuidesProvider>); await waitFor(() => expect(ready).toBe(true)); };

beforeEach(() => {
  resetRouterMock(); mockStore.clear(); seen.length = 0; ready = false;
  mockDevice.mockReset().mockResolvedValue(null);
  jest.spyOn(AccessibilityInfo, "isScreenReaderEnabled").mockResolvedValue(false);
});

it("never shows the bubble after setup was finished in onboarding", async () => {
  await onboarding(true);
  await home();
  await waitFor(() => expect(tutorial.setup.status).toBe("done"));
  expect(seen.filter(Boolean)).toEqual([]);
});

it("does not show it on a slow or lost connection either", async () => {
  await onboarding(true);
  mockDevice.mockReturnValue(new Promise(() => {}));
  await home(); await settle();
  expect(seen.filter(Boolean)).toEqual([]);
});

it("is not misled by a check that was already under way when setup finished", async () => {
  let answer!: (value: null) => void;
  mockStore.set("oneledger.ios.deviceCredentialId", "device");
  mockDevice.mockReturnValueOnce(new Promise((done) => { answer = done; })).mockResolvedValue({ status: "active" });
  const view = await render(<TrackingSetupStep onBack={() => {}} onDone={() => {}} />);
  await settle();
  await act(async () => { await saveIosSetupDone("device"); });
  await act(async () => { answer(null); });
  await settle();
  await view.unmount();
  mockDevice.mockReturnValue(new Promise(() => {}));
  await home(); await settle();
  expect(tutorial.setup.status).toBe("done");
  expect(seen.filter(Boolean)).toEqual([]);
});

it("asks to finish when onboarding was left before the last step", async () => {
  await onboarding(false);
  await home();
  await waitFor(() => expect(tutorial.stage).toBe("finish"));
});

it("offers setup when onboarding was skipped", async () => {
  await home();
  await waitFor(() => expect(tutorial.stage).toBe("fresh"));
});

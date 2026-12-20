import type { ReactElement } from "react";
import { Platform, StyleSheet } from "react-native";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import { ExperienceDiscoveryCard } from "@/features/app-experience/ExperienceDiscoveryCard";
import { CaptureHomeCard } from "@/features/capture/CaptureHomeCard";
import { GrowthHomeCard } from "@/features/growth/GrowthHomeCard";
import { GuideSuggestion } from "@/features/guides/GuideSuggestion";
import { GuidesHomeCard } from "@/features/guides/GuidesHomeCard";
import { GuidesProvider } from "@/features/guides/GuidesProvider";
import { ReportBanner } from "@/features/home/ReportBanner";
import { PlanPreviewCard } from "@/features/settings/PlanPreviewCard";
import { TrackingConsole } from "@/features/tracking/TrackingConsole";
import { resetRouterMock, router } from "@/test/router-mock";

let mockUser = "u1";
jest.mock("expo-router", () => ({ ...jest.requireActual("@/test/router-mock"), usePathname: () => "/" }));
jest.mock("@/features/auth/SessionProvider", () => ({
  useSession: () => ({ session: { user: { id: mockUser, created_at: "2020-01-01" } } }),
  useSessionUserId: () => mockUser,
}));
jest.mock("@/features/lock/LockProvider", () => ({ useLock: () => ({ locked: false, obscured: false }) }));
jest.mock("@/features/spaces/ActiveSpaceProvider", () => ({ useActiveSpace: () => ({ activeId: "s1" }) }));
jest.mock("@/features/guides/GuideOverlay", () => ({ GuideOverlay: () => null }));
const mockStore = new Map<string, string>();
jest.mock("@/lib/device-store", () => ({ deviceStore: {
  get: async (key: string) => mockStore.get(key) ?? null,
  set: async (key: string, value: string) => { mockStore.set(key, value); },
} }));
jest.mock("@/api/supabase", () => ({ supabase: { from: () => {
  const query = { select: () => query, eq: () => query, is: () => query, then: (done: (value: unknown) => void) => done({ count: 0, error: null }) };
  return query;
} } }));
jest.mock("@/features/growth/profile", () => ({ loadGrowthProfile: async () => ({ answers: {} }) }));
jest.mock("../../../../../web/shared/growth-profile", () => ({
  ...jest.requireActual("../../../../../web/shared/growth-profile"),
  activationTasks: () => [{ route: "/accounts", title: "Add a wallet", detail: "Start here." }],
}));
const mockHealth = jest.fn();
let mockCaptureSupported = true;
jest.mock("@/features/capture/capture", () => ({
  get captureSupported() { return mockCaptureSupported; },
  getCaptureHealth: () => mockHealth(),
}));
const mockDevice = jest.fn();
jest.mock("@/features/ios-shortcuts/IosStatusCard", () => ({ useTrackingDevice: () => mockDevice() }));
const mockReport = jest.fn();
const mockAck = jest.fn();
jest.mock("@/features/home/monthly-report", () => ({
  loadMonthlyReport: (...args: unknown[]) => mockReport(...args),
  acknowledgeMonthlyReport: (...args: unknown[]) => mockAck(...args),
}));
jest.mock("@/features/app-experience/discovery", () => ({
  useDiscovery: () => ({ loaded: true, userId: mockUser, record: null, decisions: { settings: "shown" } }),
  decideDiscovery: jest.fn(), hideDiscovery: jest.fn(), recordDiscovery: jest.fn(),
}));
jest.mock("@/features/app-experience/ExperienceLaunch", () => ({ useAppExperience: () => ({ featureEnabled: true, payAvailable: true }) }));
jest.mock("@/features/app-experience/store", () => ({ useExperienceSnapshot: () => ({ loaded: true, userId: mockUser, account: null, device: "account" }) }));

const settle = () => act(async () => {});
const close = (name: string) => screen.getByRole("button", { name });
const expectFullSizeTarget = (name: string) => {
  const style = close(name).props.style;
  const flat = StyleSheet.flatten(typeof style === "function" ? style({ pressed: false }) : style);
  expect(flat.width).toBeGreaterThanOrEqual(44);
  expect(flat.height).toBeGreaterThanOrEqual(44);
};

beforeEach(() => {
  resetRouterMock();
  mockStore.clear();
  mockUser = "u1";
  mockCaptureSupported = true;
  mockDevice.mockReset();
  mockHealth.mockReset().mockResolvedValue({ state: "setup_required" });
  mockReport.mockReset().mockResolvedValue({ id: "r1", periodLabel: "October 2026" });
  mockAck.mockReset();
});
const inGuides = (child: ReactElement) => <GuidesProvider>{child}</GuidesProvider>;

const banners: [string, () => ReactElement, string, string][] = [
  ["next steps", () => <GrowthHomeCard />, "Your next steps", "Dismiss next steps"],
  ["tracking invitation on Home", () => <CaptureHomeCard />, "Track your mobile money automatically", "Dismiss Automatic Tracking invitation"],
  ["tracking invitation on More", () => <TrackingConsole />, "Automatic Tracking", "Dismiss Automatic Tracking"],
  ["plans", () => <PlanPreviewCard />, "Explore plans", "Dismiss plans card"],
  ["first essentials", () => inGuides(<GuidesHomeCard loaded />), "A good place to start", "Dismiss introduction card"],
  ["guide suggestion", () => inGuides(<GuideSuggestion id="documents" />), "Want a quick pointer\\?", "Dismiss suggestion"],
];

describe.each(banners)("the %s banner", (_name, make, text, label) => {
  const shown = () => screen.queryByText(new RegExp(text));

  it("closes with a full-size x and stays closed, for this account only", async () => {
    const first = await render(make());
    await waitFor(() => expect(shown()).toBeTruthy());
    expectFullSizeTarget(label);
    await fireEvent.press(close(label));
    expect(shown()).toBeNull();
    await first.unmount();

    const again = await render(make());
    await settle();
    await settle();
    expect(shown()).toBeNull();
    await again.unmount();

    mockUser = "u2";
    await render(make());
    await waitFor(() => expect(shown()).toBeTruthy());
  });
});

describe("tracking that has stopped working", () => {
  it.each(["permission_required", "reauthentication_required"])("has no x on Home, even after the invitation was closed (%s)", async (state) => {
    mockStore.set("ol.banner.v1.u1.capture-invite", "dismissed");
    mockHealth.mockResolvedValue({ state });
    await render(<CaptureHomeCard />);
    expect(await screen.findByText(/Automatic Tracking/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Dismiss/ })).toBeNull();
  });

  it("has no x on More, even after the invitation was closed", async () => {
    mockStore.set("ol.banner.v1.u1.tracking-invite", "dismissed");
    mockHealth.mockResolvedValue({ state: "reauthentication_required" });
    await render(<TrackingConsole />);
    await settle();
    expect(screen.getByRole("link", { name: "Automatic Tracking" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Dismiss/ })).toBeNull();
  });

  it("is still found by search after the invitation was closed", async () => {
    mockStore.set("ol.banner.v1.u1.tracking-invite", "dismissed");
    await render(<TrackingConsole always />);
    await settle();
    expect(screen.getByRole("link", { name: "Automatic Tracking" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Dismiss/ })).toBeNull();
  });
});

describe("Automatic Tracking on iPhone", () => {
  const realOS = Platform.OS;
  const revoked = { status: "revoked", createdAtIso: new Date().toISOString(), lastUsedAtIso: null };
  const answer = (device: typeof revoked | null) => ({ data: { device, finished: !!device, delivery: null, now: Date.now() }, error: null, loading: false });
  beforeEach(() => { Platform.OS = "ios"; mockCaptureSupported = false; });
  afterEach(() => { Platform.OS = realOS; });

  it("closes the set-up invitation and keeps it closed", async () => {
    mockDevice.mockReturnValue(answer(null));
    const first = await render(<TrackingConsole />);
    await fireEvent.press(await screen.findByRole("button", { name: "Dismiss Automatic Tracking" }));
    expect(screen.queryByRole("link", { name: "Automatic Tracking" })).toBeNull();
    await first.unmount();
    await render(<TrackingConsole />);
    await settle();
    expect(screen.queryByRole("link", { name: "Automatic Tracking" })).toBeNull();
  });

  it("has no x once an iPhone was disconnected", async () => {
    mockStore.set("ol.banner.v1.u1.tracking-invite", "dismissed");
    mockDevice.mockReturnValue(answer(revoked));
    await render(<TrackingConsole />);
    await settle();
    expect(screen.getByRole("link", { name: "Automatic Tracking" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Dismiss/ })).toBeNull();
  });
});

describe("monthly report banner", () => {
  it("closes without opening the report, and remembers it was seen", async () => {
    await render(<ReportBanner userId="u1" spaceId="s1" />);
    await screen.findByText(/See your monthly report/);
    expectFullSizeTarget("Dismiss monthly report");
    await fireEvent.press(close("Dismiss monthly report"));
    expect(screen.queryByTestId("monthly-report-banner")).toBeNull();
    expect(mockAck).toHaveBeenCalledWith("u1", "s1", "r1");
    expect(router.push).not.toHaveBeenCalled();
  });
});

describe("App Experience card", () => {
  it("has a full-size x", async () => {
    await render(<ExperienceDiscoveryCard surface="settings" />);
    expectFullSizeTarget("Dismiss");
  });
});

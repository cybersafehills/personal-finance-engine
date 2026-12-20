import * as Linking from "expo-linking";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import More from "@/app/(app)/(tabs)/more";
import { rememberMoreFlags, resetMoreFlagsCache } from "@/features/more/flags-cache";
import { resetRouterMock, router } from "@/test/router-mock";
const mockSignOut = jest.fn();
jest.mock("@/features/spaces/ActiveSpaceProvider", () => ({ useActiveSpace: () => ({ activeId: "w1", active: null, spaces: [], setActive: () => {} }) }));
jest.mock("@/lib/device-store", () => ({ deviceStore: { get: async () => null, set: async () => {} } }));
const mockHealth = jest.fn();
const mockFlags = jest.fn();
const flags = { captureSupported: true };
jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
jest.mock("@/api/mobile-api", () => ({ fetchMoreFlags: () => mockFlags() }));
jest.mock("@/features/auth/SessionProvider", () => ({ useSessionUserId: () => "u1",
  useSession: () => ({ session: { user: { email: "me@example.com" } }, signOut: () => mockSignOut() }),
}));
jest.mock("@/features/capture/capture", () => ({
  get captureSupported() { return flags.captureSupported; },
  getCaptureHealth: () => mockHealth(),
}));
const mockReferrals = jest.fn();
jest.mock("@/features/referrals/actions", () => ({ loadReferrals: () => mockReferrals() }));
const mockDevice = jest.fn();
jest.mock("@/features/ios-shortcuts/IosStatusCard", () => ({ useTrackingDevice: () => mockDevice() }));
jest.mock("expo-linking", () => ({ openURL: jest.fn() }));
beforeEach(() => {
  resetRouterMock();
  resetMoreFlagsCache();
  mockSignOut.mockReset();
  [mockFlags, mockHealth].forEach((m) => m.mockReset());
  flags.captureSupported = true;
  mockFlags.mockResolvedValue(null);
  mockHealth.mockResolvedValue({ state: "active" });
  mockDevice.mockReturnValue({ data: null, error: null, loading: true });
  (Linking.openURL as jest.Mock).mockReset().mockResolvedValue(true);
});
describe("Option B More", () => {
  it("invites setup right below the profile while tracking is not set up", async () => {
    mockHealth.mockResolvedValue({ state: "setup_required" });
    await render(<More />);
    expect(screen.getByText("me@example.com")).toBeTruthy();
    expect(await screen.findByText("Set up")).toBeTruthy();
    const order = screen.getAllByRole("link").map((node) => node.props.accessibilityLabel);
    expect(order.slice(order.indexOf("Your profile"), order.indexOf("Your profile") + 2)).toEqual(["Your profile", "Automatic Tracking"]);
  });
  it("drops the tracking banner once setup is finished, but search still finds it", async () => {
    await render(<More />);
    await screen.findByText("Categories");
    expect(screen.queryByRole("link", { name: "Automatic Tracking" })).toBeNull();
    await fireEvent.changeText(screen.getByLabelText("Search tools"), "tracking");
    await fireEvent.press(await screen.findByRole("link", { name: "Automatic Tracking" }));
    expect(router.push).toHaveBeenLastCalledWith("/capture");
  });
  it.each([
    ["finished and waiting", { device: { status: "active", createdAtIso: new Date().toISOString(), lastUsedAtIso: null }, finished: true, delivery: { testAt: null, captureAt: null, rejection: null }, now: Date.now() }, false],
    ["not set up", { device: null, finished: false, delivery: null, now: Date.now() }, true],
    ["disconnected", { device: { status: "revoked", createdAtIso: new Date().toISOString(), lastUsedAtIso: null }, finished: true, delivery: null, now: Date.now() }, true],
    ["still checking", null, false],
  ] as const)("iPhone, %s", async (_name, data, shown) => {
    flags.captureSupported = false;
    mockDevice.mockReturnValue({ data, error: null, loading: !data });
    await render(<More />);
    await screen.findByText("Categories");
    expect(!!screen.queryByRole("link", { name: "Automatic Tracking" })).toBe(shown);
  });
  it("has a Sign out entry at the bottom, behind a confirmation", async () => {
    await render(<More />);
    await screen.findByText("Categories");
    const links = screen.getAllByRole("link").map((n) => n.props.accessibilityLabel ?? "");
    expect(links.indexOf("Settings")).toBeGreaterThanOrEqual(0);
    await fireEvent.press(screen.getByText("Sign out"));
    expect(mockSignOut).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByText("Sign out of OneLedger"));
    await waitFor(() => expect(mockSignOut).toHaveBeenCalledTimes(1));
  });
  it("draws the whole page at once: a same-size placeholder holds the tool groups until the flags are known", async () => {
    mockFlags.mockReturnValue(new Promise(() => {}));
    await render(<More />);
    expect(screen.getByTestId("more-skeleton")).toBeTruthy();
    expect(screen.getByText("Guides & help")).toBeTruthy();
    expect(screen.queryByText("Categories")).toBeNull();
  });
  it("draws the remembered tool groups on the first frame, with no placeholder", async () => {
    rememberMoreFlags("w1", { wallets: true });
    mockFlags.mockReturnValue(new Promise(() => {}));
    await render(<More />);
    expect(screen.queryByTestId("more-skeleton")).toBeNull();
    expect(screen.getByRole("link", { name: "Wallets" })).toBeTruthy();
  });
  it("keeps tools directly accessible without a category hub", async () => {
    mockFlags.mockResolvedValue({ wallets: true, paymentRequests: true });
    await render(<More />);
    await screen.findByText("Categories");
    for (const [label, path] of [["Wallets", "/wallets"], ["Financial accounts", "/accounts"], ["Import a statement", "/import-statement"], ["Spaces & members", "/space-members"], ["Categories", "/categories"], ["Statements", "/statements"], ["Goals", "/goals"], ["Payment requests", "/requests"], ["Settings", "/settings"]] as const) {
      await fireEvent.press(screen.getByRole("link", { name: label }));
      expect(router.push).toHaveBeenLastCalledWith(path);
    }
    expect(screen.queryByText("Money tools")).toBeNull();
  });
  it("uses mobile group names", async () => {
    mockFlags.mockResolvedValue({ paymentRequests: true });
    await render(<More />);
    for (const label of ["Money", "Payments", "Documents", "Spaces & connections", "Help"]) expect(screen.getByRole("header", { name: label })).toBeTruthy();
  });
  it("puts Invite friends near the top only where it is on, with the running offer under it", async () => {
    mockReferrals.mockResolvedValue({ offer: { headline: "Bring a friend" }, canApply: false, invitation: null });
    mockFlags.mockResolvedValue({ referrals: true });
    await render(<More />);
    expect(await screen.findByText("Bring a friend")).toBeTruthy();
    const order = screen.getAllByRole("link").map((node) => node.props.accessibilityLabel);
    expect(order.indexOf("Invite friends")).toBe(order.indexOf("Settings") + 1);
    await fireEvent.press(screen.getByRole("link", { name: "Invite friends" }));
    expect(router.push).toHaveBeenLastCalledWith("/referrals");
  });
  it("puts a banner after the first section, with the Invite friends promotion while a reward is running", async () => {
    mockReferrals.mockResolvedValue({ available: true, offer: { headline: null, plan: "household", referrerDays: 30, friendDays: 14, milestones: [] }, canApply: false, invitation: null, counted: 0 });
    mockFlags.mockResolvedValue({ referrals: true });
    await render(<More />);
    const banner = await screen.findByTestId("house-banner-house-invite");
    expect(screen.getByText("From OneLedger · Invite friends")).toBeTruthy();
    await fireEvent.press(banner);
    expect(router.push).toHaveBeenLastCalledWith("/referrals");
    await fireEvent.changeText(screen.getByLabelText("Search tools"), "wallet");
    expect(screen.queryByTestId("house-banner-house-invite")).toBeNull();
  });
  it("keeps Invite friends out of sight, and asks nothing, where it is off", async () => {
    mockReferrals.mockClear();
    await render(<More />);
    await screen.findByText("Categories");
    expect(screen.queryByRole("link", { name: "Invite friends" })).toBeNull();
    expect(mockReferrals).not.toHaveBeenCalled();
  });
  it("opens the profile editor from the profile card", async () => {
    await render(<More />);
    await fireEvent.press(screen.getByRole("link", { name: "Your profile" }));
    expect(router.push).toHaveBeenCalledWith("/profile");
  });
  it("does not reveal disabled features, including through search", async () => {
    mockFlags.mockResolvedValue({ bills: false, statements: false, insights: false });
    await render(<More />);
    await waitFor(() => expect(screen.queryByText("Statements")).toBeNull());
    await fireEvent.changeText(screen.getByLabelText("Search tools"), "bills");
    expect(screen.queryByRole("link", { name: "Bills" })).toBeNull();
    expect(screen.getByText("No tools found")).toBeTruthy();
  });
  it("offers dark-by-default tools only when enabled", async () => {
    mockFlags.mockResolvedValue({ bills: true, assistedPay: true, ussdDirectory: true });
    await render(<More />);
    await fireEvent.press(await screen.findByRole("link", { name: "Bills" }));
    expect(router.push).toHaveBeenCalledWith("/bills");
    for (const label of ["Payment activity", "Payment templates", "USSD directory"]) expect(screen.getByRole("link", { name: label })).toBeTruthy();
  });
  it("hides Wallets, People, Payment requests and Insights until the server turns them on", async () => {
    await render(<More />);
    await screen.findByText("Categories");
    for (const label of ["Wallets", "People & merchants", "Payment requests", "Insights"]) expect(screen.queryByRole("link", { name: label })).toBeNull();
  });
  it("searches existing tools and restores the list when cleared", async () => {
    mockFlags.mockResolvedValue({ wallets: true });
    await render(<More />);
    await fireEvent.changeText(screen.getByLabelText("Search tools"), "  wAlLeT  ");
    expect(screen.getByRole("link", { name: "Wallets" })).toBeTruthy();
    expect(screen.queryByText("Categories")).toBeNull();
    await fireEvent.press(screen.getByText("Wallets"));
    expect(router.push).toHaveBeenCalledWith("/wallets");
    await fireEvent.changeText(screen.getByLabelText("Search tools"), "");
    expect(screen.getByText("Categories")).toBeTruthy();
  });
  it("keeps the recording setup route when searching for it", async () => {
    mockHealth.mockResolvedValue({ state: "permission_required" });
    await render(<More />);
    await screen.findByText("Fix this");
    await fireEvent.changeText(screen.getByLabelText("Search tools"), "tracking");
    await fireEvent.press(screen.getByRole("link", { name: "Automatic Tracking" }));
    expect(router.push).toHaveBeenCalledWith("/connect");
  });
  it("shows Integrations, Account sharing and the Developer platform only when the server turns them on", async () => {
    await render(<More />);
    await screen.findByText("Categories");
    for (const name of ["Integrations", "Account sharing", "Developer platform"]) expect(screen.queryByRole("link", { name })).toBeNull();
    await screen.unmount();
    resetMoreFlagsCache();
    mockFlags.mockResolvedValue({ integrations: true, developer: true, spaces: true });
    await render(<More />);
    await fireEvent.press(await screen.findByRole("link", { name: "Integrations" }));
    expect(router.push).toHaveBeenLastCalledWith("/integrations");
    router.push.mockClear();
    await fireEvent.press(screen.getByRole("link", { name: "Developer platform" }));
    expect(Linking.openURL).toHaveBeenCalledWith(expect.stringMatching(/\/integrations\/developer$/));
    expect(router.push).not.toHaveBeenCalled();
  });
  it("puts every way to get help together, and says so when no mail app is set up", async () => {
    (Linking.openURL as jest.Mock).mockRejectedValue(new Error("no mail app"));
    await render(<More />);
    await fireEvent.press(screen.getByRole("link", { name: "Guides & help" }));
    expect(router.push).toHaveBeenLastCalledWith("/guides");
    await fireEvent.press(screen.getByRole("link", { name: "Contact us" }));
    expect(await screen.findByText(/No mail app is set up/)).toBeTruthy();
  });
  it("finds Settings by what is inside it", async () => {
    await render(<More />);
    await fireEvent.changeText(screen.getByLabelText("Search tools"), "app lock");
    expect(screen.getByRole("link", { name: "Settings" })).toBeTruthy();
    expect(screen.queryByText("Design preview")).toBeNull();
  });
});

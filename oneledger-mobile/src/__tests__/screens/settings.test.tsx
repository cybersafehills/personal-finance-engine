import Constants from "expo-constants";
import * as Linking from "expo-linking";
import { Platform } from "react-native";
import { fireEvent, render, screen } from "@testing-library/react-native";

import Settings from "@/app/(app)/settings";
import { setLocale } from "@/i18n/store";
import { MORE_GROUPS } from "@/features/more/groups";
import { SETTINGS_GROUPS, visibleSettingsGroups } from "@/features/settings/groups";
import { resetRouterMock, router } from "@/test/router-mock";

// The screens as they are once billing is connected; plans-hidden.test.tsx covers today.
jest.mock("@/features/plan/visibility", () => ({ plansVisible: () => true }));
jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
const mockDevice = jest.fn();
jest.mock("@/features/ios-shortcuts/IosStatusCard", () => ({ useTrackingDevice: () => mockDevice() }));
jest.mock("expo-linking", () => ({ openURL: jest.fn() }));
jest.mock("@/lib/config", () => ({ config: { apiBaseUrl: "https://www.example.test" } }));

const mockSignOut = jest.fn();
const lockState = { loading: false, available: true, enabled: false };
jest.mock("@/features/lock/LockProvider", () => ({ useLock: () => lockState }));
jest.mock("@/features/auth/SessionProvider", () => ({ useSessionUserId: () => "u1", useSession: () => ({ session: { user: { email: "me@example.com" } }, signOut: () => mockSignOut() }) }));

beforeEach(() => {
  resetRouterMock();
  mockSignOut.mockReset();
  lockState.enabled = false;
  (Linking.openURL as jest.Mock).mockReset();
  mockDevice.mockReturnValue({ data: { device: null, finished: false, delivery: null, now: Date.now() }, error: null, loading: false });
});

describe("Settings screen", () => {
  it("opens the existing plan comparison without offering a purchase", async () => {
    await render(<Settings />);
    await fireEvent.press(screen.getByRole("link", { name: "Explore plans" }));
    expect(router.push).toHaveBeenLastCalledWith("/plan-billing");
    expect(screen.queryByText(/Upgrade to Plus/i)).toBeNull();
  });

  it("requires confirmation before signing out and lets the person cancel", async () => {
    await render(<Settings />);
    await fireEvent.press(screen.getByRole("button", { name: "Sign out" }));
    expect(mockSignOut).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole("button", { name: "Cancel" }));
    expect(mockSignOut).not.toHaveBeenCalled();
    expect(screen.queryByText("Sign out?")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Sign out" }));
    await fireEvent.press(screen.getByRole("button", { name: "Sign out of OneLedger" }));
    expect(mockSignOut).toHaveBeenCalledTimes(1);
  });

  it("shows the actual appearance and app-lock values", async () => {
    lockState.enabled = true;
    await render(<Settings />);
    expect(screen.getByText("Automatic")).toBeTruthy();
    expect(screen.getByText("On")).toBeTruthy();
  });

  it("has a Language row that shows the language and opens its list", async () => {
    await render(<Settings />);
    expect(screen.getByText("English")).toBeTruthy();
    await fireEvent.press(screen.getByRole("link", { name: "Language" }));
    expect(router.push).toHaveBeenLastCalledWith({ pathname: "/regional-preferences", params: { open: "locale" } });
  });

  it("names the Language row in French", async () => {
    setLocale("fr", { persist: false });
    await render(<Settings />);
    expect(screen.getByRole("link", { name: "Langue" })).toBeTruthy();
    expect(screen.getByText("Français")).toBeTruthy();
  });

  it("explains a failed browser launch", async () => {
    (Linking.openURL as jest.Mock).mockRejectedValueOnce(new Error("no browser"));
    await render(<Settings />);
    await fireEvent.press(await screen.findByRole("link", { name: "Terms of Use" }));
    expect(await screen.findByText("Couldn't open your browser. Please try again.")).toBeTruthy();
  });

  it("shows compact mobile settings groups", async () => {
    await render(<Settings />);
    for (const g of visibleSettingsGroups()) expect(screen.getByText(g.title)).toBeTruthy();
  });

  it("opens a native screen where the app has one", async () => {
    await render(<Settings />);
    await fireEvent.press(screen.getByRole("link", { name: "App lock" }));
    expect(router.push).toHaveBeenCalledWith("/security");
  });

  it("opens the native profile editor", async () => {
    await render(<Settings />);
    await fireEvent.press(screen.getByRole("link", { name: "Your profile" }));
    expect(router.push).toHaveBeenCalledWith("/profile");
    expect(Linking.openURL).not.toHaveBeenCalled();
  });

  it("opens a tutorial for each iPhone feature this build has", async () => {
    const extra = Constants.expoConfig!.extra ??= {};
    const version = Platform.Version;
    await render(<Settings />);
    expect(screen.queryByText("Widgets & quick actions")).toBeNull();
    extra.iosSystemActions = true;
    Object.defineProperty(Platform, "Version", { configurable: true, get: () => "18.0" });
    try {
      await render(<Settings />);
      for (const [name, guide] of [["App shortcuts", "shortcuts"], ["Home and Lock Screens", "screens"], ["Controls", "controls"]]) {
        await fireEvent.press(screen.getByRole("link", { name }));
        expect(router.push).toHaveBeenLastCalledWith({ pathname: "/quick-actions/[guide]", params: { guide } });
      }
    } finally {
      delete extra.iosSystemActions;
      Object.defineProperty(Platform, "Version", { configurable: true, get: () => version });
    }
  });

  it("gives every row somewhere to go", () => {
    for (const g of SETTINGS_GROUPS) for (const r of g.rows) expect(Boolean(r.route) !== Boolean(r.webPath)).toBe(true);
  });

  it("opens its native pages in the app", async () => {
    await render(<Settings />);
    for (const [name, path] of [["Balances & data", "/privacy"], ["Sign-in & security", "/sign-in-security"], ["Plan & billing", "/plan-billing"], ["Privacy Policy", "/privacy-policy"], ["Report schedule", "/report-settings"]] as const) {
      await fireEvent.press(screen.getByRole("link", { name }));
      expect(router.push).toHaveBeenLastCalledWith(path);
    }
    expect(Linking.openURL).not.toHaveBeenCalled();
  });

  it("shows the live state of Automatic Tracking and opens it", async () => {
    await render(<Settings />);
    expect(screen.getByText("Not set up")).toBeTruthy();
    await fireEvent.press(screen.getByRole("link", { name: "Automatic Tracking" }));
    expect(router.push).toHaveBeenCalledWith("/shortcuts");
  });

  it("has one page called privacy, with the choices inside it, and nothing meant for testers", async () => {
    await render(<Settings />);
    expect(screen.queryByText("Privacy")).toBeNull();
    expect(screen.queryByText("Privacy choices")).toBeNull();
    expect(screen.queryByText("Test build")).toBeNull();
    expect(screen.queryByText(/welcome journey/)).toBeNull();
  });

  it("lists nothing that More already lists", () => {
    const more = new Set<string>(MORE_GROUPS.flatMap((g) => g.links.map((l) => l.route)));
    expect(SETTINGS_GROUPS.flatMap((g) => g.rows).filter((r) => r.route && more.has(r.route))).toEqual([]);
  });

  it("keeps Delete account last, below Sign out, and asks twice before the deletion page", async () => {
    await render(<Settings />);
    const labels = screen.getAllByRole(/^(button|link)$/).map((node) => node.props.accessibilityLabel);
    expect(labels.slice(-2)).toEqual(["Sign out", "Delete account"]);
    await fireEvent.press(screen.getByRole("button", { name: "Delete account" }));
    expect(screen.getByText("Delete your account?")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Keep my account" }));
    expect(router.push).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole("button", { name: "Delete account" }));
    await fireEvent.press(screen.getByRole("button", { name: "Yes, continue to delete" }));
    expect(router.push).toHaveBeenCalledWith("/delete-account");
    expect(Linking.openURL).not.toHaveBeenCalled();
  });
});

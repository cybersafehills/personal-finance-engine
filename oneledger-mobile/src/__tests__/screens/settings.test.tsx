import * as Linking from "expo-linking";
import { fireEvent, render, screen } from "@testing-library/react-native";

import Settings from "@/app/(app)/settings";
import { SETTINGS_GROUPS, visibleSettingsGroups } from "@/features/settings/groups";
import { resetRouterMock, router } from "@/test/router-mock";

// The screens as they are once billing is connected; plans-hidden.test.tsx covers today.
jest.mock("@/features/plan/visibility", () => ({ plansVisible: () => true }));
jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
const mockFlags = jest.fn();
jest.mock("@/api/mobile-api", () => ({ fetchMoreFlags: () => mockFlags() }));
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
  mockFlags.mockReset();
  mockFlags.mockResolvedValue({});
});

describe("Settings screen", () => {
  it("holds the groups' space with a placeholder until the flags are known, and keeps the fixed rows", async () => {
    mockFlags.mockReturnValue(new Promise(() => {}));
    await render(<Settings />);
    expect(screen.getByTestId("settings-skeleton")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Guides & help" })).toBeTruthy();
    expect(screen.getByText("Sign out")).toBeTruthy();
  });

  it("opens the existing plan comparison without offering a purchase", async () => {
    await render(<Settings />);
    await fireEvent.press(screen.getByRole("link", { name: "Explore plans" }));
    expect(router.push).toHaveBeenLastCalledWith("/plan-billing");
    expect(screen.queryByText(/Upgrade to Plus/i)).toBeNull();
  });

  it("opens the existing help guides from Support", async () => {
    await render(<Settings />);
    await fireEvent.press(screen.getByRole("link", { name: "Guides & help" }));
    expect(router.push).toHaveBeenLastCalledWith("/guides");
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

  it("explains a failed browser launch", async () => {
    (Linking.openURL as jest.Mock).mockRejectedValueOnce(new Error("no browser"));
    // The only rows that still open the web are the ones the server switches on.
    mockFlags.mockResolvedValue({ developer: true });
    await render(<Settings />);
    await fireEvent.press(await screen.findByRole("link", { name: "Developer platform" }));
    expect(await screen.findByText("Couldn't open your browser. Please try again.")).toBeTruthy();
  });

  it("shows compact mobile settings groups", async () => {
    await render(<Settings />);
    for (const g of visibleSettingsGroups(null)) expect(screen.getByText(g.title)).toBeTruthy();
  });

  it("opens a native screen where the app has one", async () => {
    await render(<Settings />);
    await fireEvent.press(screen.getByRole("link", { name: "App lock" }));
    expect(router.push).toHaveBeenCalledWith("/security");
  });

  it("opens the native profile editor", async () => {
    await render(<Settings />);
    await fireEvent.press(screen.getByRole("link", { name: "Profile & region" }));
    expect(router.push).toHaveBeenCalledWith("/profile");
    expect(Linking.openURL).not.toHaveBeenCalled();
  });

  it("gives every row somewhere to go", () => {
    for (const g of SETTINGS_GROUPS) for (const r of g.rows) expect(Boolean(r.route) !== Boolean(r.webPath)).toBe(true);
  });

  it("hides dark features unless the server says they are on", async () => {
    await render(<Settings />);
    expect(screen.queryByText("Integrations")).toBeNull();
    expect(screen.queryByText("Developer platform")).toBeNull();
    expect(screen.queryByText("Account sharing")).toBeNull();
  });

  it("shows Integrations, Developer platform and Account sharing when on", async () => {
    mockFlags.mockResolvedValue({ integrations: true, developer: true, spaces: true });
    await render(<Settings />);
    await fireEvent.press(await screen.findByRole("link", { name: "Integrations" }));
    expect(router.push).toHaveBeenCalledWith("/integrations");
    expect(Linking.openURL).not.toHaveBeenCalled();
    expect(screen.getByRole("link", { name: "Developer platform" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("link", { name: "Account sharing" }));
    expect(router.push).toHaveBeenCalledWith("/account-sharing");
  });

  it("puts Reports & plan above Security & privacy", () => {
    const titles = visibleSettingsGroups(null).map((g) => g.title);
    expect(titles.indexOf("Reports & plan")).toBe(titles.indexOf("Security & privacy") - 1);
  });

  it("opens Financial accounts and Privacy in the app", async () => {
    await render(<Settings />);
    await fireEvent.press(screen.getByRole("link", { name: "Financial accounts" }));
    await fireEvent.press(screen.getByRole("link", { name: "Privacy" }));
    expect(router.push).toHaveBeenCalledWith("/accounts");
    expect(router.push).toHaveBeenCalledWith("/privacy");
    await fireEvent.press(screen.getByRole("link", { name: "Sign-in & security" }));
    expect(router.push).toHaveBeenCalledWith("/sign-in-security");
    await fireEvent.press(screen.getByRole("link", { name: "Import a statement" }));
    expect(router.push).toHaveBeenCalledWith("/import-statement");
    await fireEvent.press(screen.getByRole("link", { name: "Plan & billing" }));
    expect(router.push).toHaveBeenCalledWith("/plan-billing");
    expect(Linking.openURL).not.toHaveBeenCalled();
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

import * as Linking from "expo-linking";
import { Share } from "react-native";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import MyBank from "@/app/(app)/my-banks/[slug]";
import MyBanks from "@/app/(app)/my-banks/index";
import { resetPins } from "@/features/my-banks/pins";
import type { ServiceCodeListItem } from "@/features/ussd/types";
import { resetRouterMock, router, setParams } from "@/test/router-mock";

const mockSnapshot = jest.fn();
const mockUsage = jest.fn();
const mockStore = new Map<string, string>();

jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
jest.mock("expo-linking", () => ({ openURL: jest.fn() }));
jest.mock("@/features/auth/SessionProvider", () => ({ useSessionUserId: () => "u1", useSession: () => ({ session: { user: { id: "u1" } } }) }));
jest.mock("@/lib/device-store", () => ({
  deviceStore: {
    get: async (k: string) => mockStore.get(k) ?? null,
    set: async (k: string, v: string) => void mockStore.set(k, v),
    remove: async (k: string) => void mockStore.delete(k),
  },
}));
jest.mock("@/features/ussd/queries", () => ({
  getDirectorySnapshot: () => mockSnapshot(),
  recordDialerUsage: (id: string) => mockUsage(id),
}));

const code = (id: string, over: Partial<ServiceCodeListItem>): ServiceCodeListItem => ({
  id, slug: id, category: "banking", name: id, template: "*334#", acceptsParameters: false, state: "published", verified: true,
  provider: "Bank of Kigali", providerSlug: "bank-of-kigali", providerKind: "bank", ...over,
});
const CODES = [
  code("bk-menu", { intent: "open_menu", verified: false, cautionText: "Check the menu names your bank." }),
  code("ekash-bk", { intent: "ekash_transfer", template: "*334*2*4#" }),
  code("ekash-gt", { intent: "ekash_transfer", template: "*600*7*2#", provider: "GT Bank Rwanda", providerSlug: "gt-bank-rwanda" }),
  code("momo-send", { intent: "send_money", name: "MoMo - send money", template: "*182*1*1*{phone}*{amount}#", acceptsParameters: true, provider: "MTN Rwanda", providerSlug: "mtn-rwanda", providerKind: "mno" }),
];
const PINNED = JSON.stringify([{ slug: "bank-of-kigali", name: "Bank of Kigali" }]);

beforeEach(() => {
  resetRouterMock();
  resetPins();
  mockStore.clear();
  [mockSnapshot, mockUsage, Linking.openURL as jest.Mock].forEach((m) => m.mockReset());
  mockSnapshot.mockResolvedValue({ codes: CODES, cachedAt: null });
  mockUsage.mockResolvedValue(undefined);
});

describe("My Banks", () => {
  it("shows each institution's logo in the list and on its own page", async () => {
    const logos = () => screen.container.queryAll((node) => node.type === "Image").length;
    const list = await render(<MyBanks />);
    await screen.findByRole("link", { name: "Bank of Kigali" });
    expect(logos()).toBe(3);
    await list.unmount();
    setParams({ slug: "bank-of-kigali" });
    await render(<MyBank />);
    await screen.findByText("Bank of Kigali");
    expect(logos()).toBe(1);
  });

  it("lists banks and Mobile Money, and opens one", async () => {
    await render(<MyBanks />);
    await fireEvent.press(await screen.findByRole("link", { name: "Bank of Kigali" }));
    expect(router.push).toHaveBeenCalledWith({ pathname: "/my-banks/[slug]", params: { slug: "bank-of-kigali" } });
    expect(screen.getByText("Mobile Money")).toBeTruthy();
    expect(Linking.openURL).not.toHaveBeenCalled();
  });

  it("pins a bank to the top, once, and remembers it on this phone", async () => {
    await render(<MyBanks />);
    await fireEvent.press(await screen.findByRole("button", { name: "Pin GT Bank Rwanda" }));
    expect(await screen.findByText("Pinned")).toBeTruthy();
    expect(screen.getAllByRole("link").map((n) => n.props.accessibilityLabel)).toEqual(["GT Bank Rwanda", "Bank of Kigali", "MTN Rwanda"]);
    await waitFor(() => expect(mockStore.get("ol.my-banks.pins.v1.u1")).toContain("gt-bank-rwanda"));
  });

  it("searches by short name", async () => {
    await render(<MyBanks />);
    await fireEvent.changeText(await screen.findByLabelText("Search"), "bk");
    expect(screen.getAllByRole("link")).toHaveLength(1);
    await fireEvent.changeText(screen.getByLabelText("Search"), "zzz");
    expect(screen.getByText("No matching bank")).toBeTruthy();
  });

  it("only names the pinned banks when offline with nothing saved", async () => {
    mockStore.set("ol.my-banks.pins.v1.u1", PINNED);
    mockSnapshot.mockResolvedValue({ codes: [], cachedAt: 1 });
    await render(<MyBanks />);
    expect(await screen.findByText("You're offline")).toBeTruthy();
    const row = await screen.findByRole("link", { name: "Bank of Kigali" });
    await fireEvent.press(row);
    expect(router.push).not.toHaveBeenCalled();
    expect(screen.queryByText("GT Bank Rwanda")).toBeNull();
  });

  it("keeps working offline from the saved codes and says when they were updated", async () => {
    mockSnapshot.mockResolvedValue({ codes: CODES, cachedAt: Date.parse("2026-12-20T08:00:00Z") });
    await render(<MyBanks />);
    expect(await screen.findByText("You're offline. These codes were last updated Dec 20, 10:00.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("link", { name: "Bank of Kigali" }));
    expect(router.push).toHaveBeenCalledWith({ pathname: "/my-banks/[slug]", params: { slug: "bank-of-kigali" } });
  });

  it("offers a retry when loading fails", async () => {
    mockSnapshot.mockRejectedValue(new Error("x"));
    await render(<MyBanks />);
    expect(await screen.findByText("Try again")).toBeTruthy();
  });
});

describe("One bank", () => {
  beforeEach(() => setParams({ slug: "bank-of-kigali" }));

  it("opens the dialer with the bank's menu code only on a tap", async () => {
    await render(<MyBank />);
    const menu = await screen.findByRole("button", { name: "Open Bank of Kigali menu, *334#" });
    expect(Linking.openURL).not.toHaveBeenCalled();
    await fireEvent.press(menu);
    expect(Linking.openURL).toHaveBeenCalledWith("tel:*334%23");
    await waitFor(() => expect(mockUsage).toHaveBeenCalledWith("bk-menu"));
  });

  it("marks an unverified code and shows its caution", async () => {
    await render(<MyBank />);
    expect(await screen.findAllByText("Not officially verified")).toHaveLength(1);
    expect(screen.getByText("Check the menu names your bank.")).toBeTruthy();
  });

  it("says when the main menu code is missing", async () => {
    setParams({ slug: "gt-bank-rwanda" });
    await render(<MyBank />);
    expect(await screen.findByText("We don't have the main menu code for GT Bank Rwanda yet.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Request a missing service" })).toBeTruthy();
  });

  it("asks for details on the code's own page instead of dialing a template", async () => {
    setParams({ slug: "mtn-rwanda" });
    await render(<MyBank />);
    await fireEvent.press(await screen.findByRole("button", { name: "MoMo - send money" }));
    expect(router.push).toHaveBeenCalledWith({ pathname: "/ussd/[slug]", params: { slug: "momo-send" } });
    expect(Linking.openURL).not.toHaveBeenCalled();
  });

  it("offers the code to share when the dialer won't open, and records nothing", async () => {
    (Linking.openURL as jest.Mock).mockRejectedValue(new Error("no dialer"));
    const share = jest.spyOn(Share, "share").mockResolvedValue({ action: "sharedAction", activityType: undefined });
    await render(<MyBank />);
    await fireEvent.press(await screen.findByRole("button", { name: "Send with eKash, *334*2*4#" }));
    expect(await screen.findByText("Couldn't open the dialer. Dial *334*2*4# yourself.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Share or copy code" }));
    expect(share).toHaveBeenCalledWith({ message: "*334*2*4#" });
    expect(mockUsage).not.toHaveBeenCalled();
    share.mockRestore();
  });

  it("dials a saved code while offline", async () => {
    mockSnapshot.mockResolvedValue({ codes: CODES, cachedAt: 1 });
    await render(<MyBank />);
    expect(await screen.findByText(/You're offline\. These codes were last updated/)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Open Bank of Kigali menu, *334#" }));
    expect(Linking.openURL).toHaveBeenCalledWith("tel:*334%23");
  });

  it("shows no codes to dial when offline with nothing saved", async () => {
    mockSnapshot.mockResolvedValue({ codes: [], cachedAt: 1 });
    await render(<MyBank />);
    expect(await screen.findByText("You're offline")).toBeTruthy();
    expect(screen.queryByText("*334#")).toBeNull();
  });
});

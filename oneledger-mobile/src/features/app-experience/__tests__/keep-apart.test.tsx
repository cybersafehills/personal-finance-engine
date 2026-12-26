import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

import { render, screen } from "@testing-library/react-native";
import { Text } from "react-native";

import PayTab from "@/app/(app)/(tabs)/pay";
import { NavigationChromeContext } from "@/components/shell/NavigationChromeContext";
import { BalanceIsland } from "@/features/pay/BalanceIsland";
import { resetRouterMock, router } from "@/test/router-mock";

// Classic and Minimal must never show each other's parts (09_MINIMAL_MODE.md).

let mockMinimal = false;
let mockPath = "/pay";
jest.mock("expo-router", () => ({ ...jest.requireActual("@/test/router-mock"), usePathname: () => mockPath }));
jest.mock("../MinimalTheme", () => ({ useMinimalMode: () => mockMinimal }));
jest.mock("../MinimalPay", () => ({ MinimalPay: () => { const { Text } = jest.requireActual("react-native"); return <Text>Minimal start page</Text>; } }));
jest.mock("@/features/privacy/PrivacyProvider", () => ({ usePrivacy: () => ({ amountsHidden: false, fullPrivacy: false }) }));
const mockWallets = jest.fn();
jest.mock("@/api/mobile-api", () => ({ fetchWallets: () => mockWallets() }));

beforeEach(() => {
  mockMinimal = false;
  mockPath = "/pay";
  resetRouterMock();
  mockWallets.mockReset().mockResolvedValue({ ok: true, workspaceId: "w1", wallets: [
    { id: "a1", name: "MTN MoMo", provider: "mtn_momo", currency: "RWF", isPrimary: true, latestTxnAt: null, balance: { status: "confirmed", amountMinor: 31508n, asOf: null, basis: "sms", reasons: [] } },
  ] });
});

describe("Minimal's balance banner", () => {
  const island = <BalanceIsland fallback={<Text>Send money</Text>} />;
  it("shows in Minimal", async () => {
    mockMinimal = true;
    await render(island);
    expect(await screen.findByTestId("balance-island")).toBeTruthy();
  });
  it("never draws in Classic, wherever it was left, and doesn't even read the balance", async () => {
    await render(island);
    expect(screen.getByText("Send money")).toBeTruthy();
    expect(screen.queryByTestId("balance-island")).toBeNull();
    expect(mockWallets).not.toHaveBeenCalled();
  });
  it("goes when the style changes to Classic", async () => {
    mockMinimal = true;
    const view = await render(island);
    await screen.findByTestId("balance-island");
    mockMinimal = false;
    await view.rerender(<BalanceIsland fallback={<Text>Send money</Text>} />);
    expect(screen.queryByTestId("balance-island")).toBeNull();
  });
});

describe("an Open Pay link", () => {
  const page = (over: Record<string, unknown> = {}) => (
    <NavigationChromeContext.Provider value={{ payOn: true, assistedOn: true, configLoaded: true, setCompact: () => {}, ...over } as never}><PayTab /></NavigationChromeContext.Provider>
  );
  const open = (over: Record<string, unknown> = {}) => render(page(over));
  it("opens Minimal's start page in Minimal", async () => {
    mockMinimal = true;
    await open();
    expect(screen.getByText("Minimal start page")).toBeTruthy();
    expect(router.navigate).not.toHaveBeenCalled();
    expect(router.push).not.toHaveBeenCalled();
  });
  it.each([[true, "/pay-new"], [false, "/pay-sheet"]])("opens Classic's own Pay over Home in Classic (assisted %s)", async (assistedOn, path) => {
    await open({ assistedOn });
    expect(screen.queryByText("Minimal start page")).toBeNull();
    expect(router.navigate).toHaveBeenCalledWith("/");
    expect(router.push).toHaveBeenCalledWith(path);
    expect(router.push).toHaveBeenCalledTimes(1);
  });
  // On a real iPhone screen stack the second link used to stop on "Loading…".
  it("opens Classic's Pay again for the next link, though the page was never taken down", async () => {
    const view = await open();
    for (const path of ["/pay-new", "/", "/pay"]) {
      mockPath = path;
      await view.rerender(page());
    }
    expect(router.push).toHaveBeenCalledTimes(2);
  });
  it("goes Home when Pay is off, and waits until that is known", async () => {
    await open({ configLoaded: false });
    expect(router.navigate).not.toHaveBeenCalled();
    await open({ payOn: false });
    expect(router.navigate).toHaveBeenCalledWith("/");
    expect(router.push).not.toHaveBeenCalled();
  });
});

describe("the code", () => {
  const root = join(__dirname, "../../..");
  const files = (readdirSync(root, { recursive: true }) as string[])
    .filter((f) => f.endsWith(".tsx") && !f.includes("__tests__"))
    .map((f) => ({ name: relative(root, join(root, f)), text: readFileSync(join(root, f), "utf8") }));

  it.each(["MinimalPay", "MinimalDock", "MinimalSaveOnSheet", "BalanceIsland"])("only draws %s where the style is checked", (part) => {
    const users = files.filter((f) => f.text.includes(`<${part}`));
    expect(users.length).toBeGreaterThan(0);
    expect(users.filter((f) => !f.text.includes("useMinimalMode()")).map((f) => f.name)).toEqual([]);
  });

  it("a page drawn differently in each style sets its whole header (pageHeader)", () => {
    const pages = files.filter((f) => f.text.includes("useMinimalMode()") && f.text.includes("<Stack.Screen options="));
    expect(pages.length).toBeGreaterThan(0);
    expect(pages.filter((f) => /<Stack\.Screen options=\{(?!pageHeader\()/.test(f.text)).map((f) => f.name)).toEqual([]);
  });
});

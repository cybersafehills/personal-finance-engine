import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import * as Linking from "expo-linking";

import SetBalance from "@/app/(app)/set-balance";
import { resetLocaleForTests } from "@/i18n";
import { resetRouterMock, router, setParams } from "@/test/router-mock";

const mockWallets = jest.fn(), mockRecord = jest.fn(), mockAdd = jest.fn();
jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
jest.mock("expo-linking", () => ({ openURL: jest.fn(() => Promise.resolve(true)) }));
jest.mock("@/features/spaces/ActiveSpaceProvider", () => ({ useActiveSpace: () => ({ activeId: "space-1" }) }));
jest.mock("@/api/mobile-api", () => ({ fetchWallets: () => mockWallets() }));
jest.mock("@/features/plan/visibility", () => ({ plansVisible: () => true }));
const mockSaid = jest.fn(), mockPlan = jest.fn();
jest.mock("@/features/growth/profile", () => ({ loadGrowthProfile: async () => ({ answers: { providers: mockSaid() } }) }));
jest.mock("@/features/plan/queries", () => ({ loadPlan: async () => ({ plan: mockPlan() }) }));
jest.mock("@/features/wallets/record", () => ({ recordBalance: (p: unknown) => mockRecord(p) }));
jest.mock("@/features/wallets/actions", () => ({ addWallet: (p: unknown) => mockAdd(p) }));

const none = { status: "unavailable", amountMinor: null, asOf: null, basis: null, reasons: ["no_baseline"] };
const momo = { id: "w1", name: "My MoMo", provider: "mtn_momo", currency: "RWF", isPrimary: true, latestTxnAt: null, balance: none };
const bank = { id: "w2", name: "Savings", provider: "bank", currency: "USD", isPrimary: false, latestTxnAt: null, balance: none };

beforeEach(() => {
  resetRouterMock();
  setParams({});
  mockWallets.mockReset().mockResolvedValue({ ok: true, workspaceId: "space-1", wallets: [momo] });
  mockSaid.mockReset().mockReturnValue([]);
  mockPlan.mockReset().mockReturnValue("personal_plus");
  mockRecord.mockReset().mockResolvedValue({ ok: true });
  mockAdd.mockReset().mockResolvedValue({ ok: true, id: "new-wallet" });
  (Linking.openURL as jest.Mock).mockClear();
});

it("records the typed balance for the wallet without one, then goes back", async () => {
  await render(<SetBalance />);
  await screen.findByText("My MoMo");
  await fireEvent.changeText(screen.getByLabelText("Your balance now (RWF)"), "78,900");
  await fireEvent.press(screen.getByRole("button", { name: "Save my balance" }));
  await waitFor(() => expect(mockRecord).toHaveBeenCalledWith({ accountId: "w1", amountMinor: 78900n }));
  expect(mockAdd).not.toHaveBeenCalled();
  expect(router.back).toHaveBeenCalled();
});

it("reads a comma as cents in a dollar wallet, shows it, and refuses an unclear amount", async () => {
  mockWallets.mockResolvedValue({ ok: true, workspaceId: "space-1", wallets: [bank] });
  await render(<SetBalance />);
  await screen.findByText("Savings");
  const field = screen.getByLabelText("Your balance now (USD)");
  await fireEvent.changeText(field, "5,000");
  await fireEvent.press(screen.getByRole("button", { name: "Save my balance" }));
  expect(await screen.findByText(/can be read two ways/)).toBeTruthy();
  expect(mockRecord).not.toHaveBeenCalled();
  await fireEvent.changeText(field, "12,50");
  expect(screen.getByText("Amount: $12.50")).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "Save my balance" }));
  await waitFor(() => expect(mockRecord).toHaveBeenCalledWith({ accountId: "w2", amountMinor: 1250n }));
});

it("records one balance when Save is tapped twice before the screen redraws", async () => {
  await render(<SetBalance />);
  await screen.findByText("My MoMo");
  await fireEvent.changeText(screen.getByLabelText("Your balance now (RWF)"), "78,900");
  const button = screen.getByRole("button", { name: "Save my balance" });
  await act(async () => { void fireEvent.press(button); void fireEvent.press(button); });
  await waitFor(() => expect(router.back).toHaveBeenCalled());
  // A slower second tap lands while the screen is still closing.
  await fireEvent.press(button);
  expect(mockRecord).toHaveBeenCalledTimes(1);
});

it("opens the dialer on MTN's balance code", async () => {
  await render(<SetBalance />);
  await fireEvent.press(await screen.findByRole("button", { name: "Dial *182*6*1#" }));
  expect(Linking.openURL).toHaveBeenCalledWith("tel:*182*6*1%23");
});

it("rejects an amount that isn't a plain number and saves nothing", async () => {
  await render(<SetBalance />);
  await screen.findByText("My MoMo");
  await fireEvent.changeText(screen.getByLabelText("Your balance now (RWF)"), "about 5k");
  await fireEvent.press(screen.getByRole("button", { name: "Save my balance" }));
  expect(await screen.findByText("Enter a whole number, like 78,900.")).toBeTruthy();
  expect(mockRecord).not.toHaveBeenCalled();
});

const noWallets = () => mockWallets.mockResolvedValue({ ok: true, workspaceId: "space-1", wallets: [] });
const chip = (name: string) => screen.findByRole("button", { name: new RegExp(`^${name}(, selected)?$`) });

it("adds a wallet first when there is none, and never twice on a retry", async () => {
  noWallets();
  mockRecord.mockResolvedValueOnce({ ok: false, message: "Couldn't save your balance. Check your connection and try again." });
  await render(<SetBalance />);
  await screen.findByText("Which wallets do you use?");
  await fireEvent.changeText(screen.getByLabelText("MTN MoMo balance now (RWF)"), "12000");
  await fireEvent.press(screen.getByRole("button", { name: "Save my wallet" }));
  expect(await screen.findByText("Couldn't save your balance. Check your connection and try again.")).toBeTruthy();
  expect(mockAdd).toHaveBeenCalledWith({ name: "MTN MoMo", provider: "mtn_momo", currency: "RWF" });
  await fireEvent.press(screen.getByRole("button", { name: "Save my wallet" }));
  await waitFor(() => expect(mockRecord).toHaveBeenLastCalledWith({ accountId: "new-wallet", amountMinor: 12000n }));
  expect(mockAdd).toHaveBeenCalledTimes(1);
  await waitFor(() => expect(router.back).toHaveBeenCalled());
});

it("shows why a wallet couldn't be added", async () => {
  noWallets();
  mockAdd.mockResolvedValue({ ok: false, message: "Couldn't add this wallet." });
  await render(<SetBalance />);
  await screen.findByText("Which wallets do you use?");
  await fireEvent.changeText(screen.getByLabelText("MTN MoMo balance now (RWF)"), "12000");
  await fireEvent.press(screen.getByRole("button", { name: "Save my wallet" }));
  expect(await screen.findByText("Couldn't add this wallet.")).toBeTruthy();
  expect(mockRecord).not.toHaveBeenCalled();
});

it("adds Airtel Money with its amount when Airtel is tapped", async () => {
  noWallets();
  await render(<SetBalance />);
  await fireEvent.press(await chip("MTN MoMo"));
  await fireEvent.press(await chip("Airtel Money"));
  expect(screen.queryByLabelText("MTN MoMo balance now (RWF)")).toBeNull();
  await fireEvent.changeText(screen.getByLabelText("Airtel Money balance now (RWF)"), "4,500");
  await fireEvent.press(screen.getByRole("button", { name: "Save my wallet" }));
  await waitFor(() => expect(mockRecord).toHaveBeenCalledWith({ accountId: "new-wallet", amountMinor: 4500n }));
  expect(mockAdd.mock.calls).toEqual([[{ name: "Airtel Money", provider: "airtel_money", currency: "RWF" }]]);
});

it("asks a new person to finish every wallet they said they use, the bank included", async () => {
  setParams({ first: "1" });
  noWallets();
  mockSaid.mockReturnValue(["mtn_momo", "airtel_money", "bank"]);
  mockAdd.mockImplementation(async (w: { provider: string }) => ({ ok: true, id: `id-${w.provider}` }));
  await render(<SetBalance />);
  await fireEvent.changeText(await screen.findByLabelText("MTN MoMo balance now (RWF)"), "1000");
  await fireEvent.changeText(screen.getByLabelText("Airtel Money balance now (RWF)"), "2000");
  await fireEvent.changeText(screen.getByLabelText("Bank name"), "Bank of Kigali");
  // Left empty: the bank is added and its balance can come later.
  await fireEvent.press(screen.getByRole("button", { name: "Save my wallets" }));
  await waitFor(() => expect(router.back).toHaveBeenCalled());
  expect(mockAdd.mock.calls.map(([w]) => [w.provider, w.name])).toEqual([["mtn_momo", "MTN MoMo"], ["airtel_money", "Airtel Money"], ["bank", "Bank of Kigali"]]);
  expect(mockRecord.mock.calls.map(([r]) => r)).toEqual([{ accountId: "id-mtn_momo", amountMinor: 1000n }, { accountId: "id-airtel_money", amountMinor: 2000n }]);
});

it("on Free, says one wallet is kept before saving, keeps it, and offers the plans for the rest", async () => {
  setParams({ first: "1" });
  noWallets();
  mockPlan.mockReturnValue("free");
  mockSaid.mockReturnValue(["mtn_momo", "airtel_money"]);
  mockAdd.mockImplementation(async (w: { provider: string }) => (w.provider === "mtn_momo" ? { ok: true, id: "momo" } : { ok: false, planLimit: true, message: "Your plan includes up to 1 wallet." }));
  await render(<SetBalance />);
  expect(await screen.findByText(/The Free plan keeps 1 wallet. We'll add MTN MoMo first/)).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText("MTN MoMo balance now (RWF)"), "1000");
  await fireEvent.press(screen.getByRole("button", { name: "Save my wallets" }));
  expect(await screen.findByText("Your plan includes up to 1 wallet.")).toBeTruthy();
  expect(mockRecord).toHaveBeenCalledWith({ accountId: "momo", amountMinor: 1000n });
  expect(router.back).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole("button", { name: "See plans" }));
  expect(router.push).toHaveBeenCalledWith("/plan-billing");
  await fireEvent.press(screen.getByRole("button", { name: "Continue with what I have" }));
  expect(router.back).toHaveBeenCalled();
});

it("adds another wallet beside the one already there", async () => {
  await render(<SetBalance />);
  await fireEvent.press(await screen.findByRole("button", { name: "Add another wallet" }));
  await fireEvent.press(await chip("Airtel Money"));
  await fireEvent.press(screen.getByRole("button", { name: "Save my wallet" }));
  await waitFor(() => expect(mockAdd).toHaveBeenCalledWith({ name: "Airtel Money", provider: "airtel_money", currency: "RWF" }));
  expect(mockAdd).toHaveBeenCalledTimes(1);
});

it("fills in the named wallet, in its own currency, with no MTN code for a bank", async () => {
  setParams({ accountId: "w2" });
  mockWallets.mockResolvedValue({ ok: true, workspaceId: "space-1", wallets: [momo, bank] });
  await render(<SetBalance />);
  await screen.findByText("Savings");
  expect(screen.queryByRole("button", { name: "Dial *182*6*1#" })).toBeNull();
  await fireEvent.changeText(screen.getByLabelText("Your balance now (USD)"), "250.50");
  await fireEvent.press(screen.getByRole("button", { name: "Save my balance" }));
  await waitFor(() => expect(mockRecord).toHaveBeenCalledWith({ accountId: "w2", amountMinor: 25050n }));
});

it("lets the person skip on the first run", async () => {
  setParams({ first: "1" });
  await render(<SetBalance />);
  await fireEvent.press(await screen.findByRole("button", { name: "Skip for now" }));
  expect(router.back).toHaveBeenCalled();
  expect(mockRecord).not.toHaveBeenCalled();
});

it("never adds a wallet when the named one isn't there", async () => {
  setParams({ accountId: "gone" });
  mockWallets.mockResolvedValue({ ok: true, workspaceId: "space-1", wallets: [] });
  await render(<SetBalance />);
  expect(await screen.findByText("That wallet isn't in this Space any more.")).toBeTruthy();
  expect(screen.queryByLabelText("Your balance now (RWF)")).toBeNull();
  expect(mockAdd).not.toHaveBeenCalled();
});

describe("in French", () => {
  beforeEach(() => resetLocaleForTests("fr"));
  afterEach(() => resetLocaleForTests("en"));

  it("asks in French and reads 78 900 as francs", async () => {
    await render(<SetBalance />);
    expect(await screen.findByText("Quel est votre solde en ce moment ?")).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText("Votre solde actuel (RWF)"), "78 900");
    await fireEvent.press(screen.getByRole("button", { name: "Enregistrer mon solde" }));
    await waitFor(() => expect(mockRecord).toHaveBeenCalledWith({ accountId: "w1", amountMinor: 78900n }));
  });

  it("refuses 12,50 for francs instead of reading it as 1 250", async () => {
    await render(<SetBalance />);
    await screen.findByText("My MoMo");
    await fireEvent.changeText(screen.getByLabelText("Votre solde actuel (RWF)"), "12,50");
    await fireEvent.press(screen.getByRole("button", { name: "Enregistrer mon solde" }));
    expect(await screen.findByText("Saisissez un nombre entier, comme 78 900.")).toBeTruthy();
    expect(mockRecord).not.toHaveBeenCalled();
  });

  it("reads 12,50 as cents for a dollar wallet", async () => {
    setParams({ accountId: "w2" });
    mockWallets.mockResolvedValue({ ok: true, workspaceId: "space-1", wallets: [momo, bank] });
    await render(<SetBalance />);
    await fireEvent.changeText(await screen.findByLabelText("Votre solde actuel (USD)"), "12,50");
    await fireEvent.press(screen.getByRole("button", { name: "Enregistrer mon solde" }));
    await waitFor(() => expect(mockRecord).toHaveBeenCalledWith({ accountId: "w2", amountMinor: 1250n }));
  });
});

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { Alert } from "react-native";

import Accounts from "@/app/(app)/accounts";
import { resetRouterMock, router, setParams } from "@/test/router-mock";

jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
const space = { active: { id: "s1", name: "Personal", kind: "personal", role: "owner" }, activeId: "s1" };
jest.mock("@/features/spaces/ActiveSpaceProvider", () => ({ useActiveSpace: () => space }));
const mockLoad = jest.fn();
jest.mock("@/features/accounts/queries", () => ({ loadAccounts: (id: string) => mockLoad(id) }));
const mockActions = { addWallet: jest.fn(), makeDefaultWallet: jest.fn(), manageWallet: jest.fn() };
jest.mock("@/features/wallets/actions", () => ({
  addWallet: (...a: unknown[]) => mockActions.addWallet(...a),
  makeDefaultWallet: (...a: unknown[]) => mockActions.makeDefaultWallet(...a),
  manageWallet: (...a: unknown[]) => mockActions.manageWallet(...a),
}));

const mockVisible = jest.fn(() => true);
jest.mock("@/features/plan/visibility", () => ({ plansVisible: () => mockVisible() }));
const mockNumbers = { load: jest.fn(), save: jest.fn() };
jest.mock("@/features/wallets/bank-numbers", () => ({
  loadBankNumbers: (...a: unknown[]) => mockNumbers.load(...a),
  saveBankNumber: (...a: unknown[]) => mockNumbers.save(...a),
}));
const mockRecord = jest.fn();
jest.mock("@/features/wallets/record", () => ({ recordBalance: (...a: unknown[]) => mockRecord(...a) }));

const rows = [
  { id: "a", name: "My MoMo", provider: "mtn_momo", currency: "RWF", isMain: true, archived: false },
  { id: "b", name: "Savings", provider: "bank", currency: "USD", isMain: false, archived: false },
  { id: "c", name: "Old", provider: "other", currency: "RWF", isMain: false, archived: true },
];

beforeEach(() => {
  resetRouterMock();
  jest.clearAllMocks();
  Object.assign(space.active, { kind: "personal", role: "owner" });
  mockLoad.mockResolvedValue(rows);
  mockVisible.mockReturnValue(true);
  mockNumbers.load.mockResolvedValue({});
  mockNumbers.save.mockResolvedValue({ ok: true });
  mockRecord.mockResolvedValue({ ok: true });
  for (const fn of Object.values(mockActions)) fn.mockResolvedValue({ ok: true });
});

describe("Financial accounts screen", () => {
  it("lists this Space's accounts and opens one in the app", async () => {
    await render(<Accounts />);
    expect(await screen.findByText("My MoMo")).toBeTruthy();
    expect(mockLoad).toHaveBeenCalledWith("s1");
    await fireEvent.press(screen.getByRole("button", { name: "View Savings" }));
    expect(router.push).toHaveBeenCalledWith({ pathname: "/wallet/[id]", params: { id: "b" } });
  });

  it("renames and sets the main account", async () => {
    await render(<Accounts />);
    await fireEvent.press(await screen.findByRole("button", { name: "Manage Savings" }));
    await fireEvent.press(screen.getByRole("button", { name: "Set as main account" }));
    await waitFor(() => expect(mockActions.makeDefaultWallet).toHaveBeenCalledWith("b"));
    await fireEvent.press(screen.getByRole("button", { name: "Rename" }));
    await fireEvent.changeText(screen.getByLabelText("Account name"), "Rainy day");
    await fireEvent.press(screen.getByRole("button", { name: "Save name" }));
    await waitFor(() => expect(mockActions.manageWallet).toHaveBeenCalledWith("b", { action: "rename", name: "Rainy day" }));
  });

  it("archives only after confirmation", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    await render(<Accounts />);
    await fireEvent.press(await screen.findByRole("button", { name: "Manage Savings" }));
    await fireEvent.press(screen.getByRole("button", { name: "Archive" }));
    expect(mockActions.manageWallet).not.toHaveBeenCalled();
    await act(async () => { alert.mock.calls[0][2]![1].onPress!(); });
    expect(mockActions.manageWallet).toHaveBeenCalledWith("b", { action: "archive" });
    alert.mockRestore();
  });

  it("restores an archived account and shows why a change failed", async () => {
    mockActions.manageWallet.mockResolvedValue({ ok: false, message: "Verify your two-step sign-in before changing this wallet." });
    await render(<Accounts />);
    await fireEvent.press(await screen.findByRole("button", { name: "Restore Old" }));
    expect(mockActions.manageWallet).toHaveBeenCalledWith("c", { action: "restore" });
    expect(await screen.findByText("Verify your two-step sign-in before changing this wallet.")).toBeTruthy();
  });

  it("adds an account, and keeps the form when it fails", async () => {
    mockActions.addWallet.mockResolvedValueOnce({ ok: false, message: "Couldn't add this wallet." });
    await render(<Accounts />);
    await fireEvent.press(await screen.findByRole("button", { name: "Add account" }));
    await fireEvent.changeText(screen.getByLabelText("Account name"), "Pocket");
    await fireEvent.press(screen.getByRole("button", { name: /^Type: / }));
    await fireEvent.press(screen.getByRole("radio", { name: "Cash" }));
    await fireEvent.press(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByText("Couldn't add this wallet.")).toBeTruthy();
    expect(screen.getByLabelText("Account name").props.value).toBe("Pocket");
    await fireEvent.press(screen.getByRole("button", { name: "Create account" }));
    await waitFor(() => expect(screen.queryByText("New account")).toBeNull());
    expect(mockActions.addWallet).toHaveBeenLastCalledWith({ name: "Pocket", provider: "cash", currency: "RWF" });
  });

  async function fillBank(number?: string) {
    await fireEvent.press(await screen.findByRole("button", { name: /^Type: / }));
    await fireEvent.press(screen.getByRole("radio", { name: "Bank" }));
    await fireEvent.changeText(screen.getByLabelText("Account name"), "Equity Bank");
    if (number) await fireEvent.changeText(screen.getByLabelText("Account number (optional)"), number);
    await fireEvent.press(screen.getByRole("button", { name: "Create account" }));
  }

  it("asks for a new bank account's balance in a pop-up, then goes back to the wallets", async () => {
    setParams({ add: "1" });
    mockActions.addWallet.mockResolvedValue({ ok: true, id: "new" });
    await render(<Accounts />);
    await fillBank("4002 111 222333");
    expect(mockActions.addWallet).toHaveBeenCalledWith({ name: "Equity Bank", provider: "bank", currency: "RWF", number: "4002 111 222333" });
    expect(await screen.findByText("How much is in Equity Bank now?")).toBeTruthy();
    expect(router.back).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByLabelText("Your balance now (RWF)"), "78,900");
    await fireEvent.press(screen.getByRole("button", { name: "Save my balance" }));
    await waitFor(() => expect(mockRecord).toHaveBeenCalledWith({ accountId: "new", amountMinor: 78900n }));
    await waitFor(() => expect(router.back).toHaveBeenCalledTimes(1));
    expect(screen.queryByText("How much is in Equity Bank now?")).toBeNull();
  });

  it("keeps the pop-up open and says why when the balance could not be saved", async () => {
    mockActions.addWallet.mockResolvedValue({ ok: true, id: "new" });
    mockRecord.mockResolvedValue({ ok: false, message: "Couldn't save your balance." });
    await render(<Accounts />);
    await fireEvent.press(await screen.findByRole("button", { name: "Add account" }));
    await fillBank();
    await fireEvent.changeText(await screen.findByLabelText("Your balance now (RWF)"), "500");
    await fireEvent.press(screen.getByRole("button", { name: "Save my balance" }));
    expect(await screen.findByText("Couldn't save your balance.")).toBeTruthy();
    expect(screen.getByText("How much is in Equity Bank now?")).toBeTruthy();
  });

  it("refuses a number that isn't one before anything is created", async () => {
    setParams({ add: "1" });
    await render(<Accounts />);
    await fillBank("*182*1#");
    expect(await screen.findByText(/^Check the account number/)).toBeTruthy();
    expect(mockActions.addWallet).not.toHaveBeenCalled();
  });

  it("lets a full plan fill the form, then shows the plans beside Create, keeping what was typed", async () => {
    setParams({ add: "1" });
    mockActions.addWallet.mockResolvedValue({ ok: false, planLimit: true, message: "Your plan includes up to 1 wallet." });
    await render(<Accounts />);
    await fillBank("400211122233");
    expect(await screen.findByText("Your plan includes up to 1 wallet.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "See plans" }));
    expect(router.push).toHaveBeenCalledWith("/plan-billing");
    expect(screen.getByLabelText("Account name").props.value).toBe("Equity Bank");
    expect(screen.queryByText(/^How much is in/)).toBeNull();
  });

  it("shows the plans when restoring goes over the plan", async () => {
    mockActions.manageWallet.mockResolvedValue({ ok: false, planLimit: true, message: "Your plan includes up to 1 wallet." });
    await render(<Accounts />);
    await fireEvent.press(await screen.findByRole("button", { name: "Restore Old" }));
    expect(await screen.findByRole("button", { name: "See plans" })).toBeTruthy();
  });

  it("adds a number to a bank account that is already here", async () => {
    await render(<Accounts />);
    await fireEvent.press(await screen.findByRole("button", { name: "Manage Savings" }));
    await fireEvent.press(screen.getByRole("button", { name: "Add account number" }));
    await fireEvent.changeText(screen.getByLabelText("Account number"), "0012-3400");
    await fireEvent.press(screen.getByRole("button", { name: "Save number" }));
    await waitFor(() => expect(mockNumbers.save).toHaveBeenCalledWith("b", "0012-3400"));
  });

  it("shows only the end of a saved number, and offers numbers for banks only", async () => {
    mockNumbers.load.mockResolvedValue({ b: "4002111222333" });
    await render(<Accounts />);
    expect(await screen.findByText(/•••• 2333/)).toBeTruthy();
    expect(screen.queryByText(/4002111222333/)).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Manage My MoMo" }));
    expect(screen.queryByRole("button", { name: /account number/ })).toBeNull();
  });

  it("offers no changes to someone who is not the owner", async () => {
    space.active.role = "viewer";
    await render(<Accounts />);
    expect(await screen.findByText("My MoMo")).toBeTruthy();
    for (const name of ["Manage Savings", "Add account", "Restore Old"]) expect(screen.queryByRole("button", { name })).toBeNull();
  });

  it("shows a retry when the list cannot load", async () => {
    mockLoad.mockRejectedValueOnce(new Error("offline"));
    await render(<Accounts />);
    await fireEvent.press(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByText("My MoMo")).toBeTruthy();
  });
});

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { Alert } from "react-native";

import Accounts from "@/app/(app)/accounts";
import { resetRouterMock, router } from "@/test/router-mock";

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

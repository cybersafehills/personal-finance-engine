import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import Moves from "@/app/(app)/moves";
import { MoveCard } from "@/features/transactions/MoveCard";
import { MoveError, type Move } from "@/features/transactions/moves";
import { resetLocaleForTests, setLocale } from "@/i18n";
import { resetRouterMock, router } from "@/test/router-mock";

const mockLoad = jest.fn();
const mockLoadFor = jest.fn();
const mockAnswer = jest.fn();
const mockUndo = jest.fn();
let mockRole = "owner";

jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
jest.mock("@/features/spaces/ActiveSpaceProvider", () => ({
  useActiveSpace: () => {
    const active = { id: "w1", name: "Home", kind: "household", role: mockRole };
    return { active, activeId: "w1", spaces: [active] };
  },
}));
jest.mock("@/features/transactions/moves", () => ({
  ...jest.requireActual("@/features/transactions/moves"),
  loadMoves: (...a: unknown[]) => mockLoad(...a),
  loadMovesFor: (...a: unknown[]) => mockLoadFor(...a),
  answerMove: (...a: unknown[]) => mockAnswer(...a),
  undoMove: (...a: unknown[]) => mockUndo(...a),
}));

const move: Move = {
  linkId: null, workspaceId: "w1", amountMinor: 5000, currency: "RWF",
  out: { id: "a", wallet: "MoMo", occurredAt: "2026-11-18T10:00:00Z" },
  in: { id: "b", wallet: "Bank", occurredAt: "2026-11-18T10:05:00Z" },
};
const marked: Move = { ...move, linkId: "l1" };

beforeEach(() => {
  resetRouterMock();
  mockRole = "owner";
  for (const fn of [mockLoad, mockLoadFor, mockAnswer, mockUndo]) fn.mockReset();
  mockAnswer.mockResolvedValue(undefined);
  mockUndo.mockResolvedValue(undefined);
});
afterEach(() => resetLocaleForTests());

describe("Moves screen", () => {
  it("marks nothing until the person says so, then marks that pair", async () => {
    mockLoad.mockResolvedValue({ suggested: [move], marked: [], refused: [] });
    await render(<Moves />);
    const mark = await screen.findByRole("button", { name: "Mark MoMo to Bank as a move" });
    expect(screen.getByText("5,000 RWF")).toBeTruthy();
    expect(mockAnswer).not.toHaveBeenCalled();
    await fireEvent.press(mark);
    await waitFor(() => expect(mockAnswer).toHaveBeenCalledWith(move, "linked"));
  });

  it("records a refusal, and undoes a marked move", async () => {
    mockLoad.mockResolvedValue({ suggested: [move], marked: [{ ...marked, out: { ...move.out, wallet: "Cash" } }], refused: [] });
    await render(<Moves />);
    await fireEvent.press(await screen.findByRole("button", { name: "MoMo to Bank is not a move" }));
    await waitFor(() => expect(mockAnswer).toHaveBeenCalledWith(move, "dismissed"));
    await fireEvent.press(screen.getByRole("button", { name: "Undo your answer for Cash to Bank" }));
    await waitFor(() => expect(mockUndo).toHaveBeenCalledWith("l1"));
  });

  it("keeps the pair and says so when saving fails", async () => {
    mockLoad.mockResolvedValue({ suggested: [move], marked: [], refused: [] });
    mockAnswer.mockRejectedValue(new MoveError("One of these entries is already part of a move."));
    await render(<Moves />);
    await fireEvent.press(await screen.findByRole("button", { name: "Mark MoMo to Bank as a move" }));
    expect(await screen.findByText("One of these entries is already part of a move.")).toBeTruthy();
    expect(screen.getByText("MoMo to Bank")).toBeTruthy();
  });

  it("shows moves without buttons to someone who is not an owner", async () => {
    mockRole = "member";
    mockLoad.mockResolvedValue({ suggested: [], marked: [marked], refused: [] });
    await render(<Moves />);
    expect(await screen.findByText("MoMo to Bank")).toBeTruthy();
    expect(screen.getByText("Only an owner of this Space can change moves.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Undo/ })).toBeNull();
  });

  it("speaks French", async () => {
    setLocale("fr");
    mockLoad.mockResolvedValue({ suggested: [move], marked: [], refused: [] });
    await render(<Moves />);
    expect(await screen.findByRole("button", { name: "Marquer MoMo vers Bank comme mouvement" })).toBeTruthy();
  });
});

describe("The move card on an entry's page", () => {
  it("shows nothing for an ordinary entry", async () => {
    mockLoadFor.mockResolvedValue({ marked: null, suggested: [] });
    await render(<MoveCard transactionId="a" />);
    await waitFor(() => expect(mockLoadFor).toHaveBeenCalledWith("a"));
    expect(screen.queryByText("MOVE BETWEEN YOUR WALLETS")).toBeNull();
  });

  it("offers a likely pair to an owner only", async () => {
    mockLoadFor.mockResolvedValue({ marked: null, suggested: [move] });
    const view = await render(<MoveCard transactionId="a" />);
    await fireEvent.press(await screen.findByRole("button", { name: "Mark MoMo to Bank as a move" }));
    await waitFor(() => expect(mockAnswer).toHaveBeenCalledWith(move, "linked"));
    await view.unmount();
    mockRole = "viewer";
    await render(<MoveCard transactionId="a" />);
    await waitFor(() => expect(mockLoadFor.mock.calls.length).toBeGreaterThan(1));
    expect(screen.queryByText("MOVE BETWEEN YOUR WALLETS")).toBeNull();
  });

  it("undoes a marked move and opens its other entry", async () => {
    mockLoadFor.mockResolvedValue({ marked, suggested: [] });
    await render(<MoveCard transactionId="b" />);
    await fireEvent.press(await screen.findByRole("button", { name: "Open the other entry" }));
    expect(router.push).toHaveBeenCalledWith({ pathname: "/transaction/[id]", params: { id: "a" } });
    await fireEvent.press(screen.getByRole("button", { name: "Undo your answer for MoMo to Bank" }));
    await waitFor(() => expect(mockUndo).toHaveBeenCalledWith("l1"));
  });
});

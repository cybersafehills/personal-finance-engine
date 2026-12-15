import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { Alert } from "react-native";

import ImportStatement from "@/app/(app)/import-statement";
import { resetRouterMock } from "@/test/router-mock";

jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
jest.mock("@/features/spaces/ActiveSpaceProvider", () => ({ useActiveSpace: () => ({ activeId: "s1" }) }));
const mockPrivacy = { amountsHidden: false };
jest.mock("@/features/privacy/PrivacyProvider", () => ({ usePrivacy: () => mockPrivacy }));
const mockSources = jest.fn();
jest.mock("@/features/sharing/sharing", () => ({ loadSharedSources: () => mockSources() }));
const mockPick = jest.fn();
const mockImport = jest.fn();
jest.mock("@/features/statement-import/import", () => ({ MAX_ROWS: 5000, pickStatement: () => mockPick(), importRows: (...a: unknown[]) => mockImport(...a) }));

const source = (id: string, name: string, currency = "RWF") => ({ id, name, provider: "bank", currency, maskedIdentifier: null, ceiling: "personal_only", links: [] });
const picked = { kind: "picked", name: "aug.csv", parsed: { headers: ["Date", "Amount", "Description"], rows: [["01/08/2026", "-1000", "Shop"], ["02/08/2026", "2500", "Salary"], ["not a date", "5", "Bad"]] } };

beforeEach(() => {
  resetRouterMock();
  jest.clearAllMocks();
  mockPrivacy.amountsHidden = false;
  mockSources.mockResolvedValue([source("a", "Bank A"), source("b", "Bank B"), source("u", "Dollars", "USD")]);
  mockPick.mockResolvedValue(picked);
  mockImport.mockResolvedValue({ ok: true, created: 2, flagged: 0, skipped: 0 });
});

describe("Import a statement screen", () => {
  it("never guesses between accounts, and leaves out other currencies", async () => {
    await render(<ImportStatement />);
    await fireEvent.press(await screen.findByRole("button", { name: "Choose a CSV file" }));
    expect(screen.getByRole("button", { name: "Choose an account first" }).props.accessibilityState.disabled).toBe(true);
    expect(screen.queryByText(/Dollars/)).toBeNull();
    expect(screen.getByText(/other currencies/)).toBeTruthy();
  });

  it("previews, then imports only after confirmation", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    await render(<ImportStatement />);
    await fireEvent.press(await screen.findByRole("button", { name: /^Import into/ }));
    await fireEvent.press(screen.getByRole("radio", { name: "Bank B · Bank" }));
    await fireEvent.press(screen.getByRole("button", { name: "Choose a CSV file" }));
    expect(await screen.findByText("2 transactions can be imported · 1 can't be read")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Import 2 transactions" }));
    expect(alert.mock.calls[0][0]).toBe("Import 2 transactions into Bank B?");
    expect(mockImport).not.toHaveBeenCalled();
    await act(async () => { alert.mock.calls[0][2]![1].onPress!(); });
    expect(mockImport.mock.calls[0][0]).toBe("b");
    expect(mockImport.mock.calls[0][1].map((r: { direction: string; amount_minor: number }) => [r.direction, r.amount_minor])).toEqual([["out", 1000], ["in", 2500]]);
    expect(await screen.findByText("Statement imported")).toBeTruthy();
    alert.mockRestore();
  });

  it("keeps the file and shows why when the import fails", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    mockSources.mockResolvedValue([source("a", "Bank A")]);
    mockImport.mockResolvedValue({ ok: false, message: "We couldn't confirm the import." });
    await render(<ImportStatement />);
    await fireEvent.press(await screen.findByRole("button", { name: "Choose a CSV file" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Import 2 transactions" }));
    await act(async () => { alert.mock.calls[0][2]![1].onPress!(); });
    expect(await screen.findByText("We couldn't confirm the import.")).toBeTruthy();
    expect(screen.getByText("aug.csv")).toBeTruthy();
    alert.mockRestore();
  });

  it("hides preview amounts in privacy mode", async () => {
    mockPrivacy.amountsHidden = true;
    await render(<ImportStatement />);
    await fireEvent.press(await screen.findByRole("button", { name: "Choose a CSV file" }));
    expect(await screen.findByText("Money in •••••• · Money out ••••••")).toBeTruthy();
    expect(screen.queryByText(/2,500/)).toBeNull();
  });
});

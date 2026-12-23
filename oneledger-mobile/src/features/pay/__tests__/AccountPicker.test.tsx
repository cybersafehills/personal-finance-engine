import { fireEvent, render, screen } from "@testing-library/react-native";

import { AccountPicker } from "../AccountPicker";

jest.mock("@/api/supabase", () => ({ supabase: null }));

const mtn = { id: "a1", name: "My MoMo", provider: "mtn_momo" };
const airtel = { id: "a2", name: "Airtel line", provider: "airtel_money" };
const bank = { id: "a3", name: "Savings", provider: "bank" };

describe("AccountPicker provider tiles", () => {
  it("shows the network tile beside a single compact account", async () => {
    await render(<AccountPicker appearance="compact" accounts={[mtn]} selectedId="a1" onSelect={() => {}} />);
    expect(screen.getByTestId("logo-mtn_momo", { hidden: true })).toBeTruthy();
    expect(screen.getByLabelText("Paying from My MoMo")).toBeTruthy();
  });

  it("shows each mobile-money logo in the list, and no logo for a bank it cannot name", async () => {
    await render(<AccountPicker appearance="compact" accounts={[mtn, airtel, bank]} selectedId="a1" onSelect={() => {}} />);
    await fireEvent.press(screen.getByRole("button", { name: "Paying from My MoMo. Change account" }));
    // One MTN logo on the button and one in the list; one Airtel logo; the bank has a plain icon.
    expect(screen.getAllByTestId("logo-mtn_momo", { hidden: true })).toHaveLength(2);
    expect(screen.getAllByTestId("logo-airtel_money", { hidden: true })).toHaveLength(1);
    expect(screen.getAllByTestId(/^logo-/, { hidden: true })).toHaveLength(3);
  });
});

/** iOS reads an accessible view and everything inside it as one item, so a control in another control can't be reached. */
function hiddenInside(node: ReturnType<typeof screen.getByRole>): string | null {
  for (let up = node.parent; up; up = up.parent) if (up.props.accessible === true) return String(up.props.accessibilityLabel ?? "unnamed");
  return null;
}

describe("AccountPicker with VoiceOver", () => {
  it("lets every account be reached, chosen and closed", async () => {
    const onSelect = jest.fn();
    await render(<AccountPicker accounts={[mtn, airtel, bank]} selectedId="a1" onSelect={onSelect} />);
    const open = () => fireEvent.press(screen.getByRole("button", { name: "Paying from My MoMo. Change account" }));
    await open();
    const rows = screen.getAllByRole("radio");
    expect(rows.map((row) => row.props.accessibilityLabel)).toEqual(["My MoMo", "Airtel line", "Savings"]);
    expect(rows.map(hiddenInside)).toEqual([null, null, null]);
    await fireEvent.press(screen.getByRole("button", { name: "Close account list" }));
    expect(screen.queryAllByRole("radio")).toHaveLength(0);
    expect(onSelect).not.toHaveBeenCalled();
    await open();
    await fireEvent.press(screen.getByRole("radio", { name: "Airtel line" }));
    expect(onSelect).toHaveBeenCalledWith("a2");
  });

  it("closes with the two-finger escape gesture", async () => {
    await render(<AccountPicker accounts={[mtn, airtel]} selectedId="a1" onSelect={() => {}} />);
    await fireEvent.press(screen.getByRole("button", { name: "Paying from My MoMo. Change account" }));
    let around = screen.getByRole("radio", { name: "Airtel line" }).parent;
    while (around && !around.props.onAccessibilityEscape) around = around.parent;
    await fireEvent(around!, "accessibilityEscape");
    expect(screen.queryAllByRole("radio")).toHaveLength(0);
  });
});

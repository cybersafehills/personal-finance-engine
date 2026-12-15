import { fireEvent, render, screen } from "@testing-library/react-native";

import { AccountPicker } from "../AccountPicker";

jest.mock("@/api/supabase", () => ({ supabase: null }));

const mtn = { id: "a1", name: "My MoMo", provider: "mtn_momo" };
const airtel = { id: "a2", name: "Airtel line", provider: "airtel_money" };
const bank = { id: "a3", name: "Savings", provider: "bank" };

describe("AccountPicker provider tiles", () => {
  it("shows the network tile beside a single compact account", async () => {
    await render(<AccountPicker appearance="compact" accounts={[mtn]} selectedId="a1" onSelect={() => {}} />);
    expect(screen.getByText("MTN", { hidden: true })).toBeTruthy();
    expect(screen.getByLabelText("Paying from My MoMo")).toBeTruthy();
  });

  it("shows a tile per mobile-money account in the list, and none for a bank", async () => {
    await render(<AccountPicker appearance="compact" accounts={[mtn, airtel, bank]} selectedId="a1" onSelect={() => {}} />);
    await fireEvent.press(screen.getByRole("button", { name: "Paying from My MoMo. Change account" }));
    // One MTN tile on the button and one in the list; one Airtel tile; the bank has none.
    expect(screen.getAllByText("MTN", { hidden: true })).toHaveLength(2);
    expect(screen.getAllByText("AI", { hidden: true })).toHaveLength(1);
    expect(screen.getAllByTestId("provider-logo", { hidden: true })).toHaveLength(3);
  });
});

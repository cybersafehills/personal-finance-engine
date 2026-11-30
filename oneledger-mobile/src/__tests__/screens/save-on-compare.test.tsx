import * as Linking from "expo-linking";
import { fireEvent, render, screen } from "@testing-library/react-native";

import SaveOnCompare from "@/app/(app)/save-on-compare";

jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
jest.mock("expo-linking", () => ({ openURL: jest.fn() }));

describe("Save On design comparison (development preview)", () => {
  it("shows both designs, switches inside the pop-up, and sends nothing", async () => {
    const fetchSpy = jest.spyOn(global, "fetch");
    await render(<SaveOnCompare />);
    await fireEvent.press(screen.getByRole("button", { name: "Open A: Bars" }));
    expect(screen.getByText(/That saves 50 RWF/)).toBeTruthy();
    expect(screen.queryByText("You save")).toBeNull();

    await fireEvent.press(screen.getByRole("button", { name: "B: Numbers" }));
    expect(screen.getByText("You save")).toBeTruthy();
    expect(screen.queryByText(/That saves/)).toBeNull();
    expect(screen.getByText("You'll send and approve 2 separate payments.")).toBeTruthy();

    await fireEvent.press(screen.getByRole("button", { name: "Split into 2 parts" }));
    expect(screen.getByText("Preview only: nothing was sent.")).toBeTruthy();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(Linking.openURL).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it("shows the large saving too", async () => {
    await render(<SaveOnCompare />);
    await fireEvent.press(screen.getByRole("button", { name: "Large saving: 180,000 RWF" }));
    await fireEvent.press(screen.getByRole("button", { name: "Open B: Numbers" }));
    expect(screen.getByText("1,000 RWF")).toBeTruthy();
  });
});

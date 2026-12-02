import { fireEvent, render, screen } from "@testing-library/react-native";

import Privacy from "@/app/(app)/privacy";
import { resetRouterMock, router } from "@/test/router-mock";

jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
const mockToggle = jest.fn();
const mockFull = jest.fn();
const state = { amountsHidden: false, fullPrivacy: false, saveError: null as string | null };
jest.mock("@/features/privacy/PrivacyProvider", () => ({
  usePrivacy: () => ({ ...state, toggleAmountsHidden: () => mockToggle(), setFullPrivacy: (next: boolean) => mockFull(next) }),
}));

beforeEach(() => {
  resetRouterMock();
  jest.clearAllMocks();
  Object.assign(state, { amountsHidden: false, fullPrivacy: false, saveError: null });
});

describe("Privacy screen", () => {
  it("drives the app's own privacy settings", async () => {
    await render(<Privacy />);
    await fireEvent(screen.getByLabelText("Hide balances"), "valueChange", true);
    expect(mockToggle).toHaveBeenCalledTimes(1);
    await fireEvent(screen.getByLabelText("Full privacy mode"), "valueChange", true);
    expect(mockFull).toHaveBeenCalledWith(true);
  });

  it("does not flip the balance setting when it already matches", async () => {
    await render(<Privacy />);
    await fireEvent(screen.getByLabelText("Hide balances"), "valueChange", false);
    expect(mockToggle).not.toHaveBeenCalled();
  });

  it("locks Hide balances on while full privacy is on, and shows a save problem", async () => {
    Object.assign(state, { amountsHidden: true, fullPrivacy: true, saveError: "Could not be saved." });
    await render(<Privacy />);
    expect(screen.getByLabelText("Hide balances").props.disabled).toBe(true);
    expect(screen.getByText("Could not be saved.")).toBeTruthy();
  });

  it("links to export and deletion inside the app", async () => {
    await render(<Privacy />);
    await fireEvent.press(screen.getByRole("link", { name: "Export or delete your data" }));
    expect(router.push).toHaveBeenCalledWith("/delete-account");
  });
});

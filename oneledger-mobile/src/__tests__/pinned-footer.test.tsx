import { render, screen } from "@testing-library/react-native";
import { StyleSheet, type ViewStyle } from "react-native";

import { Button, Screen, Text } from "@/components/ds";
import { NavigationChromeContext, useNavigationChrome } from "@/components/shell/NavigationChromeContext";
import { PAY_EDGE, PAY_SIZE } from "@/components/shell/dockClearance";
import { BUTTON_HEIGHT } from "@/theme/tokens";

jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));

const flat = (style: unknown) => StyleSheet.flatten(style as ViewStyle);

function WithPay({ pay, children }: { pay: boolean; children: React.ReactNode }) {
  const chrome = useNavigationChrome();
  return <NavigationChromeContext.Provider value={{ ...chrome, payFloating: pay }}>{children}</NavigationChromeContext.Provider>;
}
const page = (pay: boolean, disabled = false) => (
  <WithPay pay={pay}><Screen footer={<Button label="Save" size="pinned" fullWidth disabled={disabled} />}><Text>Page</Text></Screen></WithPay>
);

describe("an action pinned to a page", () => {
  it("floats over the page with no bar behind it, and lets touches through beside it", async () => {
    await render(page(true));
    const footer = screen.getByTestId("pinned-footer");
    const content = footer.children[0] as typeof footer;
    expect(flat(footer.props.style)).toMatchObject({ position: "absolute" });
    expect(flat(footer.props.style)?.backgroundColor).toBeUndefined();
    expect(flat(content.props.style)?.backgroundColor).toBeUndefined();
    expect(footer.props.pointerEvents).toBe("box-none");
  });

  it("is as tall as Pay and leaves room for it, only while Pay is there", async () => {
    expect(BUTTON_HEIGHT.pinned).toBe(PAY_SIZE);
    const room = () => flat((screen.getByTestId("pinned-footer").children[0] as ReturnType<typeof screen.getByTestId>).props.style)?.paddingRight;
    const view = await render(page(true));
    expect(Number(room())).toBeGreaterThan(PAY_EDGE + PAY_SIZE);
    await view.unmount();
    await render(page(false));
    expect(room()).toBeUndefined();
  });

  it("stays solid while it is dimmed", async () => {
    await render(page(true, true));
    const button = screen.getByRole("button", { name: "Save" });
    expect(flat(button.parent!.props.style)?.backgroundColor).toBeTruthy();
  });
});

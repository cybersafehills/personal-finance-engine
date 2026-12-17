import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { Stack } from "expo-router";
import { Keyboard, Text } from "react-native";

import { resetJourneyLookForTests, setJourneyLook } from "@/features/journey/look";
import { contrastRatio } from "@/theme/contrast";
import { authScenes } from "@/theme/journey-art";
import { MAX_FONT_SCALE } from "@/theme/typography";

import { AuthField, AuthScene } from "../AuthScene";

jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));

afterEach(() => resetJourneyLookForTests());

it("turns the phone's clock and battery light on the night scene, dark by day", async () => {
  resetJourneyLookForTests(() => new Date(2026, 11, 17, 12));
  const bar = jest.spyOn(Stack, "Screen");
  await render(<AuthScene title="Welcome back" subtitle="Sign in to see your money."><Text>form</Text></AuthScene>);
  expect(bar.mock.calls.at(-1)?.[0].options).toEqual({ statusBarStyle: "dark" });
  await act(async () => setJourneyLook("night"));
  expect(bar.mock.calls.at(-1)?.[0].options).toEqual({ statusBarStyle: "light" });
});

it.each(["day", "night"] as const)("keeps the company line readable on the hill by %s", (look) => {
  expect(contrastRatio(authScenes[look].onHill, authScenes[look].hillNear)).toBeGreaterThanOrEqual(4.5);
});

it("gives the number pad a Done bar, and other keyboards none", async () => {
  const dismiss = jest.spyOn(Keyboard, "dismiss");
  const view = await render(<AuthField label="Code" keyboardType="number-pad" />);
  const bar = view.container.queryAll((n) => n.type === "RCTInputAccessoryView")[0];
  expect(bar.props.nativeID).toBe(screen.getByLabelText("Code").props.inputAccessoryViewID);
  await fireEvent.press(screen.getByRole("button", { name: "Done" }));
  expect(dismiss).toHaveBeenCalled();
  await view.rerender(<AuthField label="Email" keyboardType="email-address" />);
  expect(screen.queryByRole("button", { name: "Done" })).toBeNull();
});

it("says a field's help, then its error, and caps how far its text grows", async () => {
  const view = await render(<AuthField label="Code" help="You can paste it." />);
  expect(screen.getByLabelText("Code").props).toMatchObject({ accessibilityHint: "You can paste it.", "aria-invalid": false, maxFontSizeMultiplier: MAX_FONT_SCALE });
  await view.rerender(<AuthField label="Code" help="You can paste it." error="Wrong code." />);
  expect(screen.getByLabelText("Code").props).toMatchObject({ accessibilityHint: "Wrong code.", "aria-invalid": true });
});

import { fireEvent, render, screen } from "@testing-library/react-native";

import { JourneyPreview } from "../JourneyPreview";
import { COPY } from "../steps";

jest.mock("expo-router", () => ({ Stack: { Screen: () => null }, router: { back: jest.fn(), replace: jest.fn(), canGoBack: () => true } }));
jest.mock("@/lib/device-store", () => ({ deviceStore: { get: async () => null, set: async () => {}, remove: async () => {} } }));
jest.mock("react-native-safe-area-context", () => {
  const { View } = jest.requireActual("react-native");
  return { SafeAreaView: View, useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) };
});

test("walks forward and back, counting questions, then steps", async () => {
  await render(<JourneyPreview />);
  expect(screen.getByRole("header", { name: COPY.welcome.title })).toBeTruthy();
  expect(screen.getByLabelText("Getting started")).toBeTruthy();

  await fireEvent.press(screen.getByRole("button", { name: COPY.welcome.cta }));
  expect(screen.getByRole("header", { name: COPY.value.title })).toBeTruthy();
  expect(screen.getByLabelText("Getting started")).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: COPY.value.cta }));
  expect(screen.getByText("Question 1 of 5")).toBeTruthy();
  expect(screen.getByLabelText("Question 1 of 5, required")).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "Back" }));

  await fireEvent.press(screen.getByRole("button", { name: "Back" }));
  expect(screen.getByRole("header", { name: COPY.welcome.title })).toBeTruthy();
});

test("every step can be drawn, and a skip also moves on", async () => {
  await render(<JourneyPreview start={10} />);
  await fireEvent.press(screen.getByRole("button", { name: COPY.phone.skip! }));
  expect(screen.getByLabelText("Step 5 of 8, required")).toBeTruthy();
  expect(screen.getByText("Step 5 of 8")).toBeTruthy();
  for (const id of ["preferences", "lock", "ready", "plans"] as const) {
    await fireEvent.press(screen.getByRole("button", { name: COPY[id].cta }));
  }
  expect(screen.getByLabelText("Getting started")).toBeTruthy();
});

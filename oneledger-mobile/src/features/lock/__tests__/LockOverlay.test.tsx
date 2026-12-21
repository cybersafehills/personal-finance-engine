import { render, screen } from "@testing-library/react-native";

import { LockOverlay } from "../LockOverlay";

const mockWindow = jest.fn();
jest.mock("react-native-screens", () => ({
  FullWindowOverlay: (props: { children: unknown }) => { mockWindow(); return props.children; },
}));
jest.mock("../LockScreen", () => {
  const { Text: MockText } = jest.requireActual("react-native");
  return { LockScreen: ({ mode }: { mode: string }) => <MockText>{mode}</MockText> };
});

// An open sheet is presented over the root view; only a window of its own covers it.
it.each(["locked", "cover"] as const)("draws the iOS %s screen in its own window, above open sheets", async (mode) => {
  mockWindow.mockClear();
  await render(<LockOverlay mode={mode} />);
  expect(screen.getByText(mode)).toBeTruthy();
  expect(mockWindow).toHaveBeenCalled();
});

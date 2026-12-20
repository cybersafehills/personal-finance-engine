import { fireEvent, render, screen } from "@testing-library/react-native";

import { SessionStartupScreen } from "@/features/auth/SessionStartupScreen";

it("shows progress without offering another concurrent restoration", async () => {
  await render(<SessionStartupScreen error={null} onRetry={jest.fn()} />);
  // The black logo screen, continuous with the native splash; screen readers hear what is happening.
  expect(screen.getByLabelText("Opening OneLedger")).toBeTruthy();
  expect(screen.queryByRole("button")).toBeNull();
});

it("announces a startup failure and lets the person retry", async () => {
  const retry = jest.fn();
  await render(<SessionStartupScreen error="Your sign-in couldn't be restored. Please try again." onRetry={retry} />);
  expect(screen.getByRole("alert")).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "Try again" }));
  expect(retry).toHaveBeenCalledTimes(1);
});

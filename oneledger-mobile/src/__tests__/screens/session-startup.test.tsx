import { fireEvent, render, screen } from "@testing-library/react-native";

import { SessionStartupScreen } from "@/features/auth/SessionStartupScreen";

it("shows progress without offering another concurrent restoration", async () => {
  await render(<SessionStartupScreen error={null} onRetry={jest.fn()} />);
  expect(screen.getByText("Opening OneLedger")).toBeTruthy();
  expect(screen.getByLabelText("Restoring your sign-in")).toBeTruthy();
  expect(screen.queryByRole("button")).toBeNull();
});

it("announces a startup failure and lets the person retry", async () => {
  const retry = jest.fn();
  await render(<SessionStartupScreen error="Your sign-in couldn't be restored. Please try again." onRetry={retry} />);
  expect(screen.getByRole("alert")).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "Try again" }));
  expect(retry).toHaveBeenCalledTimes(1);
});

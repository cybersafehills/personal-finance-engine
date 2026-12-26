import { fireEvent, render, screen } from "@testing-library/react-native";
import { Keyboard } from "react-native";

import { resetRouterMock, router } from "@/test/router-mock";

import { ActionProblem } from "../ActionProblem";
import { billingAvailable } from "../billing";

jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
beforeEach(() => resetRouterMock());

it("opens the plans from a message about the plan, even before the App Store has answered", async () => {
  const hide = jest.spyOn(Keyboard, "dismiss");
  expect(billingAvailable()).toBe(false);
  await render(<ActionProblem problem={{ message: "Your plan includes up to 1 wallet.", plan: true }} />);
  expect(screen.getByRole("alert")).toHaveTextContent("Your plan includes up to 1 wallet.");
  expect(hide).toHaveBeenCalled();
  await fireEvent.press(screen.getByRole("button", { name: "See plans" }));
  expect(router.push).toHaveBeenCalledWith("/plan-billing");
  hide.mockRestore();
});

it("offers no plans for another failure", async () => {
  await render(<ActionProblem problem={{ message: "Couldn't save." }} />);
  expect(screen.queryByRole("button", { name: "See plans" })).toBeNull();
});

it("is gone after a visit to the plans, and back if the plan still refuses", async () => {
  const view = await render(<ActionProblem problem={{ message: "Full.", plan: true }} />);
  const problem = { message: "Full.", plan: true };
  await view.rerender(<ActionProblem problem={problem} />);
  await fireEvent.press(screen.getByRole("button", { name: "See plans" }));
  expect(screen.queryByText("Full.")).toBeNull();
  await view.rerender(<ActionProblem problem={{ ...problem }} />);
  expect(screen.getByText("Full.")).toBeOnTheScreen();
});

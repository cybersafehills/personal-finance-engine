import { fireEvent, render, screen } from "@testing-library/react-native";
import { PaymentClearButton } from "../PaymentClearButton";

it("discards a recovered payment on tap without deleting just one digit", async () => {
  const remove = jest.fn(), discard = jest.fn();
  await render(<PaymentClearButton restored disabled={false} onDelete={remove} onDiscard={discard} />);
  await fireEvent.press(screen.getByRole("button", { name: "Discard payment draft" }));
  expect(discard).toHaveBeenCalledTimes(1);
  expect(remove).not.toHaveBeenCalled();
});
it("deletes normally and offers full discard on hold, with disabled actions while submitting", async () => {
  const remove = jest.fn(), discard = jest.fn();
  const view = await render(<PaymentClearButton restored={false} disabled={false} onDelete={remove} onDiscard={discard} />);
  await fireEvent.press(screen.getByRole("button", { name: "Delete last digit" }));
  await fireEvent(screen.getByRole("button", { name: "Delete last digit" }), "longPress");
  expect(remove).toHaveBeenCalledTimes(1);
  expect(discard).toHaveBeenCalledTimes(1);
  await view.rerender(<PaymentClearButton restored disabled onDelete={remove} onDiscard={discard} />);
  await fireEvent.press(screen.getByRole("button", { name: "Discard payment draft" }));
  expect(discard).toHaveBeenCalledTimes(1);
});

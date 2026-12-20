import { fireEvent, render, screen } from "@testing-library/react-native";
import { Keypad } from "../Keypad";

const noop = () => {};

it("discards a recovered payment on tap without deleting just one digit", async () => {
  const remove = jest.fn(), discard = jest.fn();
  await render(<Keypad symbols restored onDigit={noop} onDelete={remove} onClear={noop} onDiscard={discard} />);
  await fireEvent.press(screen.getByRole("button", { name: "Discard payment draft" }));
  expect(discard).toHaveBeenCalledTimes(1);
  expect(remove).not.toHaveBeenCalled();
});

it("deletes normally and discards on hold, and does neither while submitting", async () => {
  const remove = jest.fn(), discard = jest.fn();
  const pad = (props: { restored?: boolean; disabled?: boolean }) => <Keypad symbols onDigit={noop} onDelete={remove} onClear={noop} onDiscard={discard} {...props} />;
  const view = await render(pad({}));
  await fireEvent.press(screen.getByRole("button", { name: "Delete last digit" }));
  await fireEvent(screen.getByRole("button", { name: "Delete last digit" }), "longPress");
  expect(remove).toHaveBeenCalledTimes(1);
  expect(discard).toHaveBeenCalledTimes(1);
  await view.rerender(pad({ restored: true, disabled: true }));
  await fireEvent.press(screen.getByRole("button", { name: "Discard payment draft" }));
  expect(discard).toHaveBeenCalledTimes(1);
});

it("gives delete's corner to # when asked", async () => {
  const typed = jest.fn();
  await render(<Keypad symbols hashKey onDigit={typed} onDelete={noop} onClear={noop} />);
  expect(screen.queryByRole("button", { name: "Delete last digit" })).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: "Hash" }));
  expect(typed).toHaveBeenCalledWith("#");
});

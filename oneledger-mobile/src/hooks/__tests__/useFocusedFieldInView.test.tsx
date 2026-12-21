import { act, renderHook } from "@testing-library/react-native";
import { Keyboard, TextInput, type ScrollViewInstance } from "react-native";

import { useFocusedFieldInView } from "@/hooks/useFocusedFieldInView";

const scrollTo = jest.fn();
let shown: () => void = () => {};
const inner = {};
/** A page whose visible part is 200 tall, starting 100 from the top of the window. */
const page = {
  getNativeScrollRef: () => ({ measureInWindow: (done: (...n: number[]) => void) => done(0, 100, 390, 200) }),
  getInnerViewRef: () => inner,
  scrollTo,
} as unknown as ScrollViewInstance;

function focus(top: number) {
  jest.spyOn(TextInput.State, "currentlyFocusedInput").mockReturnValue({
    measureInWindow: (done: (...n: number[]) => void) => done(0, top, 300, 50),
    measureLayout: (_: unknown, done: (...n: number[]) => void) => done(0, 260),
  } as unknown as ReturnType<typeof TextInput.State.currentlyFocusedInput>);
}

beforeEach(() => {
  scrollTo.mockReset();
  jest.spyOn(Keyboard, "addListener").mockImplementation(((_: string, run: () => void) => { shown = run; return { remove: jest.fn() }; }) as never);
});
afterEach(() => jest.restoreAllMocks());

describe("useFocusedFieldInView", () => {
  it("scrolls a covered field, with its label, to the top of the page", async () => {
    await renderHook(() => useFocusedFieldInView({ current: page }));
    focus(290); // Its lower part is below the 300 line the keyboard left.
    await act(async () => shown());
    expect(scrollTo).toHaveBeenCalledWith({ y: 220, animated: true });
  });

  it("leaves the page alone when the field and the one below it already fit", async () => {
    await renderHook(() => useFocusedFieldInView({ current: page }));
    focus(150);
    await act(async () => shown());
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it("scrolls when the field fits but the one below it would be hidden", async () => {
    await renderHook(() => useFocusedFieldInView({ current: page }));
    focus(180); // Its box ends at 230; the next field needs up to 320, past the 300 line.
    await act(async () => shown());
    expect(scrollTo).toHaveBeenCalledWith({ y: 220, animated: true });
  });

  it("also scrolls when called for a newly focused field, with the keyboard already open", async () => {
    const { result } = await renderHook(() => useFocusedFieldInView({ current: page }));
    focus(290);
    await act(async () => result.current());
    expect(scrollTo).toHaveBeenCalledWith({ y: 220, animated: true });
  });

  it("does nothing when no field has focus", async () => {
    await renderHook(() => useFocusedFieldInView({ current: page }));
    jest.spyOn(TextInput.State, "currentlyFocusedInput").mockReturnValue(null as never);
    await act(async () => shown());
    expect(scrollTo).not.toHaveBeenCalled();
  });
});

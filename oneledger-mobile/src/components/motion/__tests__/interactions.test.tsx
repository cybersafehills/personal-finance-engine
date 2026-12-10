import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { AccessibilityInfo, Alert, Text } from "react-native";

import { AnimatedAmount, rollPlan } from "@/components/motion/AnimatedAmount";
import { DynamicSheet, sheetRelease } from "@/components/motion/DynamicSheet";
import { ElasticCardStack } from "@/components/motion/ElasticCardStack";
import { fractionAt, HapticDial, snap } from "@/components/motion/HapticDial";
import { HoldToConfirmButton } from "@/components/motion/HoldToConfirmButton";
import { ParticleBurst, particles } from "@/components/motion/ParticleBurst";
import { ScratchReveal, scratchedCells } from "@/components/motion/ScratchReveal";
import { tiltFor } from "@/components/motion/TiltShineCard";
import { resetMotionPreferencesForTests, setMotionPreference } from "@/motion/preferences";

const mockHaptic = jest.fn();
jest.mock("@/motion/haptics", () => ({ haptic: (kind: string) => mockHaptic(kind) }));
jest.mock("@/lib/device-store", () => ({ deviceStore: { get: async () => null, set: async () => {} } }));

beforeEach(() => {
  resetMotionPreferencesForTests();
  mockHaptic.mockClear();
  jest.useFakeTimers();
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

const advance = (ms: number) => act(async () => { jest.advanceTimersByTime(ms); });
const confirmation = { title: "Remove?", message: "Gone for good.", confirmLabel: "Remove", cancelLabel: "Keep" };

describe("hold to confirm", () => {
  const setup = async (props: Partial<React.ComponentProps<typeof HoldToConfirmButton>> = {}) => {
    const onConfirm = jest.fn();
    await render(<HoldToConfirmButton label="Remove it" onConfirm={onConfirm} confirmation={confirmation} {...props} />);
    return { onConfirm, button: screen.getByRole("button", { name: "Remove it" }) };
  };

  it("runs once after a full hold, and not for an early release", async () => {
    const { onConfirm, button } = await setup();
    await fireEvent(button, "pressIn");
    await advance(1199);
    await fireEvent(button, "pressOut");
    await advance(5000);
    expect(onConfirm).not.toHaveBeenCalled();
    await fireEvent(button, "pressIn");
    await advance(1200);
    await fireEvent(button, "pressOut");
    await advance(5000);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("cannot be activated while disabled", async () => {
    const { onConfirm, button } = await setup({ disabled: true });
    await fireEvent(button, "pressIn");
    await advance(2000);
    await fireEvent(button, "accessibilityTap");
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("abandons a hold when the control goes away", async () => {
    const onConfirm = jest.fn();
    const tree = await render(<HoldToConfirmButton label="Remove it" onConfirm={onConfirm} confirmation={confirmation} />);
    await fireEvent(screen.getByRole("button", { name: "Remove it" }), "pressIn");
    await tree.unmount();
    await advance(2000);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("gives screen readers a dialog instead of a hold", async () => {
    jest.spyOn(AccessibilityInfo, "isScreenReaderEnabled").mockResolvedValue(true);
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    const { onConfirm, button } = await setup();
    await advance(0);
    await fireEvent.press(button);
    await fireEvent(button, "accessibilityTap");
    expect(alert).toHaveBeenCalledTimes(1);
    expect(alert.mock.calls[0][0]).toBe("Remove?");
    expect(onConfirm).not.toHaveBeenCalled();
    await act(async () => { alert.mock.calls[0][2]![1].onPress!(); });
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
});

describe("animated amount", () => {
  it("rolls only between two real figures", () => {
    expect(rollPlan("900", "900")).toBeNull();
    expect(rollPlan("••••••", "900")).toBeNull();
    expect(rollPlan("Loading…", "900")).toBeNull();
    expect(rollPlan("900", "1,000")!.map((c) => c.to).join("")).toBe("1,000");
  });

  const amount = (value: string, identity = "a", enabled = true) => (
    <AnimatedAmount value={value} identity={identity} enabled={enabled}><Text>{value}</Text></AnimatedAmount>
  );

  it("shows the exact final text, announced once, then settles to plain text", async () => {
    const tree = await render(amount("RWF 900"));
    await tree.rerender(amount("RWF 1,000"));
    expect(screen.getByLabelText("RWF 1,000")).toBeTruthy();
    await advance(500);
    expect(screen.getByText("RWF 1,000")).toBeTruthy();
  });

  it("does not roll for another wallet, a hidden figure or reduced motion", async () => {
    const tree = await render(amount("900"));
    await tree.rerender(amount("100", "b"));
    expect(screen.getByText("100")).toBeTruthy();
    await tree.rerender(amount("••••••", "b", false));
    expect(screen.getByText("••••••")).toBeTruthy();
    await act(async () => setMotionPreference("reduceMotion", true));
    await tree.rerender(amount("500", "b"));
    await tree.rerender(amount("700", "b"));
    expect(screen.getByText("700")).toBeTruthy();
  });
});

describe("haptic dial", () => {
  it("snaps inside the range without drift", () => {
    expect(snap(47, { min: 0, max: 100, step: 5 })).toBe(45);
    expect(snap(130, { min: 0, max: 100, step: 5 })).toBe(100);
    expect(snap(Number.NaN, { min: 10, max: 20, step: 1 })).toBe(10);
    expect(fractionAt(100, 50, 100, 100, "rotary")).toBeCloseTo(0.25);
    expect(fractionAt(-5, 0, 100, 10, "linear")).toBe(0);
  });

  it("adjusts by button and screen reader, and stops at the ends", async () => {
    const onChange = jest.fn();
    await render(<HapticDial label="Wants" value={45.5} onChange={onChange} />);
    await fireEvent.press(screen.getByRole("button", { name: "Increase Wants" }));
    expect(onChange).toHaveBeenLastCalledWith(46);
    // Called directly: the test renderer drops custom events on views that decline touches.
    const adjust = (label: string, actionName: string) => act(async () => { screen.getByLabelText(label).props.onAccessibilityAction({ nativeEvent: { actionName } }); });
    await adjust("Wants", "decrement");
    expect(onChange).toHaveBeenLastCalledWith(45);
    onChange.mockClear();
    await render(<HapticDial label="Full" value={100} onChange={onChange} />);
    await adjust("Full", "increment");
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe("scratch to reveal", () => {
  it("clears the cells under the finger only", () => {
    expect(scratchedCells(0, 0, 160, 80, 8)).toEqual([0]);
    expect(scratchedCells(80, 40, 0, 0, 8)).toEqual([]);
    expect(scratchedCells(80, 40, 160, 80, 500)).toHaveLength(128);
  });

  it("can be opened without scratching, reporting it once", async () => {
    const onReveal = jest.fn();
    await render(<ScratchReveal onReveal={onReveal}><Text>Well done</Text></ScratchReveal>);
    await fireEvent.press(screen.getByRole("button", { name: "Reveal without scratching" }));
    expect(screen.queryByTestId("scratch-cover")).toBeNull();
    expect(screen.getByText("Well done")).toBeTruthy();
    expect(onReveal).toHaveBeenCalledTimes(1);
  });
});

describe("card stack", () => {
  const items = ["One", "Two", "Three"].map((label) => ({ id: label, label, content: <Text>{label}</Text> }));
  it("exposes only the chosen card until expanded, and never reorders", async () => {
    const onSelect = jest.fn();
    await render(<ElasticCardStack items={items} onSelect={onSelect} />);
    expect(screen.queryByText("Two")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Show all 3 cards" }));
    expect(screen.getAllByRole("radio").map((r) => r.props.accessibilityLabel)).toEqual(["One", "Two", "Three"]);
    await fireEvent.press(screen.getByRole("radio", { name: "Two" }));
    expect(onSelect).toHaveBeenCalledWith("Two");
    expect(screen.getByText("Two")).toBeTruthy();
    expect(screen.queryByText("One")).toBeNull();
  });
});

describe("dynamic sheet", () => {
  it("reads a drag as dismiss, expand, collapse or stay", () => {
    expect(sheetRelease(120, 0, false, false)).toBe("dismiss");
    expect(sheetRelease(10, 1, false, false)).toBe("dismiss");
    expect(sheetRelease(-60, 0, true, false)).toBe("expand");
    expect(sheetRelease(120, 0, true, true)).toBe("collapse");
    expect(sheetRelease(20, 0.1, true, false)).toBe("stay");
  });

  it("refuses to close while locked", async () => {
    const onClose = jest.fn();
    await render(<DynamicSheet visible locked onClose={onClose}><Text>Saving</Text></DynamicSheet>);
    await fireEvent.press(screen.getByTestId("sheet-backdrop", { includeHiddenElements: true }));
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("particles and tilt", () => {
  it("plays once, cleans up, and stays still when celebrations are off", async () => {
    const tree = await render(<ParticleBurst burst={0} />);
    expect(screen.queryByTestId("particle-burst", { includeHiddenElements: true })).toBeNull();
    await tree.rerender(<ParticleBurst burst={1} />);
    expect(screen.getByTestId("particle-burst", { includeHiddenElements: true })).toBeTruthy();
    await advance(900);
    expect(screen.queryByTestId("particle-burst", { includeHiddenElements: true })).toBeNull();
    await act(async () => setMotionPreference("celebrations", false));
    await tree.rerender(<ParticleBurst burst={2} />);
    expect(screen.queryByTestId("particle-burst", { includeHiddenElements: true })).toBeNull();
  });

  it("caps the particle count and the tilt", () => {
    expect(particles(500, 100)).toHaveLength(40);
    expect(tiltFor(1000, -50, 100, 100)).toEqual({ rotateX: 5, rotateY: 5 });
    expect(tiltFor(50, 50, 100, 100)).toEqual({ rotateX: -0, rotateY: 0 });
  });
});

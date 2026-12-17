import { fireEvent, render, screen } from "@testing-library/react-native";
import { useState } from "react";

import { FilterBar } from "../FilterBar";
import { SegmentedControl } from "../SegmentedControl";
import { SelectField } from "../SelectField";

const many = Array.from({ length: 12 }, (_, i) => ({ value: `p${i}`, label: `Provider ${i}` }));

describe("SegmentedControl", () => {
  it("is one radio group; the chosen segment is selected and a tap changes it", async () => {
    const onChange = jest.fn();
    await render(<SegmentedControl label="Direction" value="out" onChange={onChange} options={[{ value: "out", label: "Money out" }, { value: "in", label: "Money in" }]} />);
    expect(screen.getByLabelText("Direction")).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Money out" }).props.accessibilityState.selected).toBe(true);
    await fireEvent.press(screen.getByRole("radio", { name: "Money out" }));
    expect(onChange).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole("radio", { name: "Money in" }));
    expect(onChange).toHaveBeenCalledWith("in");
  });
  it("keeps every segment at least 44pt tall", async () => {
    await render(<SegmentedControl label="When" value="a" onChange={jest.fn()} options={[{ value: "a", label: "A" }, { value: "b", label: "B" }]} />);
    expect(screen.getByRole("radio", { name: "A" })).toHaveStyle({ minHeight: 44 });
  });
});

describe("FilterBar", () => {
  it("shows a short list as one chip row with All, and toggles a choice off", async () => {
    const onChange = jest.fn();
    await render(<FilterBar label="Status" options={[{ value: "a", label: "Approved" }]} value="a" onChange={onChange} />);
    expect(screen.getByRole("button", { name: "All" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Approved, selected" }));
    expect(onChange).toHaveBeenCalledWith(null);
  });
  it("has no All chip and never clears when the choice is required", async () => {
    const onChange = jest.fn();
    await render(<FilterBar label="Period" allLabel={null} options={[{ value: "a", label: "Week" }, { value: "b", label: "Month" }]} value="a" onChange={onChange} />);
    expect(screen.queryByRole("button", { name: "All" })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Month" }));
    expect(onChange).toHaveBeenCalledWith("b");
  });
  it("turns a long list into one selector button instead of a pill cloud", async () => {
    await render(<FilterBar label="Provider" options={many} value={null} onChange={jest.fn()} />);
    expect(screen.getAllByRole("button")).toHaveLength(1);
    expect(screen.queryByText("Provider 3")).toBeNull();
  });
});

describe("SelectField", () => {
  function Harness() {
    const [value, setValue] = useState<string | null>(null);
    return <SelectField label="Provider" allLabel="All providers" options={many} value={value} onChange={setValue} />;
  }
  it("opens a searchable sheet, filters, selects, shows the active badge and resets", async () => {
    await render(<Harness />);
    await fireEvent.press(screen.getByRole("button", { name: /Provider: All providers/ }));
    await fireEvent.changeText(screen.getByLabelText("Search"), "provider 11");
    expect(screen.queryByRole("radio", { name: "Provider 3" })).toBeNull();
    await fireEvent.press(screen.getByRole("radio", { name: "Provider 11" }));
    expect(screen.getByRole("button", { name: /Provider: Provider 11, filter on/ })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: /Provider: Provider 11/ }));
    await fireEvent.press(screen.getByRole("button", { name: "Reset" }));
    expect(screen.getByRole("button", { name: /Provider: All providers\. Change/ })).toBeTruthy();
  });
  it("says so when a search has no matches", async () => {
    await render(<Harness />);
    await fireEvent.press(screen.getByRole("button", { name: /Provider:/ }));
    await fireEvent.changeText(screen.getByLabelText("Search"), "zzzz");
    expect(screen.getByText("No matches")).toBeTruthy();
  });
});

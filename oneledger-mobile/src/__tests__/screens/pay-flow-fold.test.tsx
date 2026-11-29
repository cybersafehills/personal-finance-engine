import { render, screen } from "@testing-library/react-native";

import { initialsOf, Payee, StepTrail } from "@/features/pay/FlowParts";

describe("payment flow pieces", () => {
  it("takes initials from letters only, so a bare number gets an icon", () => {
    expect(initialsOf("Aline Uwase")).toBe("AU");
    expect(initialsOf("078 812 3456")).toBe("");
  });

  it("shows who and the full number, with no mascot and no success tick", async () => {
    await render(<><StepTrail current={3} /><Payee name="Jean" detail="078 812 3456" /></>);
    expect(screen.getByText("078 812 3456")).toBeTruthy();
    expect(screen.queryByTestId(/^fold-/, { includeHiddenElements: true })).toBeNull();
    expect(screen.queryByTestId("status-tick")).toBeNull();
  });
});

import { render, screen } from "@testing-library/react-native";

import { dialCodeSize, initialsOf, Payee, StepTrail } from "@/features/pay/FlowParts";

describe("payment flow pieces", () => {
  it("sizes a dial code so all of it fits on one line, even with large text", () => {
    const code = "*182*1*1*0786983866*10000#";
    for (const [width, scale] of [[390, 1], [390, 1.25], [320, 1]]) {
      const size = dialCodeSize(code, width, scale);
      expect(size).toBeGreaterThanOrEqual(11);
      expect(code.length * 0.64 * size * scale).toBeLessThanOrEqual(width - 68);
    }
    expect(dialCodeSize("*182#", 390, 1)).toBe(22);
  });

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

  it("never draws a utility with a person's face", async () => {
    // Only the sticker face is a drawn emoji; the bill icon is a plain symbol.
    const face = /"imageUri"|"source"|\p{Extended_Pictographic}/u;
    const person = await render(<Payee name="WASAC 4567" detail="customer number 1234567" />);
    const asPerson = JSON.stringify(person.toJSON());
    await person.unmount();
    const bill = await render(<Payee name="WASAC 4567" detail="customer number 1234567" bill />);
    expect(asPerson).toMatch(face);
    expect(JSON.stringify(bill.toJSON())).not.toMatch(face);
  });
});

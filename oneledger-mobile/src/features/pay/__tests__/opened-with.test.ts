import { openedWithValues } from "../opened-with";

describe("openedWithValues", () => {
  it("is true for anything a link fills in, so an old draft is not restored over it", () => {
    for (const p of [{ to: "0781234567" }, { contact: "c" }, { saved: "s" }, { template: "t" }, { merchantCode: "123" }, { amount: "150000" }, { name: "Landlord" }]) {
      expect(openedWithValues(p)).toBe(true);
    }
  });
  it("is false for a plain pay form, which may restore the last draft", () => {
    expect(openedWithValues({})).toBe(false);
  });
});

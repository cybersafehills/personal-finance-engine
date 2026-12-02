import { isCompleteCode, isDialCode, telHrefForCode } from "../saved-codes";

describe("dial codes", () => {
  it("accepts codes that start with * or # and hold only digits, * and #", () => {
    expect(isDialCode("*182*1*1#")).toBe(true);
    expect(isDialCode("#123#")).toBe(true);
    expect(isDialCode("0788123456")).toBe(false);
    expect(isDialCode("*abc#")).toBe(false);
    expect(isDialCode("*#")).toBe(false);
  });
  it("is complete only with a closing #", () => {
    expect(isCompleteCode("*182*1")).toBe(false);
    expect(isCompleteCode("*182#")).toBe(true);
  });
  it("writes # as %23 in the dial link", () => {
    expect(telHrefForCode("*182*1*1#")).toBe("tel:*182*1*1%23");
  });
});

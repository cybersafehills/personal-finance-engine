import { badgeText, inboxAccessibilityLabel } from "../badge";

describe("inbox badge", () => {
  it("caps the text at 99+ and hides at zero", () => {
    expect(badgeText(0)).toBeNull();
    expect(badgeText(7)).toBe("7");
    expect(badgeText(99)).toBe("99");
    expect(badgeText(100)).toBe("99+");
  });

  it("labels the button like the web", () => {
    expect(inboxAccessibilityLabel(0)).toBe("Inbox");
    expect(inboxAccessibilityLabel(1)).toBe("Inbox, 1 item need your attention");
    expect(inboxAccessibilityLabel(2)).toBe("Inbox, 2 items need your attention");
  });
});

import { pendingNote } from "../WalletCarousel";

const balance = { amountRwf: 4698, asOfIso: "2026-12-15T12:00:00Z", pendingCount: 1, pendingEffectRwf: -1000 };

describe("pendingNote", () => {
  it("counts one change in the singular and shows the estimate beside the reported balance", () => {
    const note = pendingNote(balance, false);
    expect(note).toMatch(/^1 local change not yet confirmed\./);
    expect(note).toContain("3,698");
  });

  it("uses the plural for several changes", () => {
    expect(pendingNote({ ...balance, pendingCount: 3 }, false)).toMatch(/^3 local changes /);
  });

  it("never reveals the estimate while amounts are hidden", () => {
    expect(pendingNote(balance, true)).toBe("1 local change not yet confirmed.");
  });
});

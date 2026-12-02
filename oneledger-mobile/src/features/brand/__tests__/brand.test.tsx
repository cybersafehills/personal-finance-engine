import { act, render, screen } from "@testing-library/react-native";

import { setFoldAllowedByServer } from "@/components/brand/flags";
import { FoldFigure } from "@/components/brand/FoldFigure";
import { foldPoseForNotification } from "@/components/brand/fold";
import {
  armGreeting,
  claimGreeting,
  endGreeting,
  getGreeting,
  noteScreen,
} from "@/features/brand/signin-greeting";

describe("returning-user greeting eligibility", () => {
  beforeEach(endGreeting);

  it("does nothing unless an explicit sign-in armed it (restore, refresh, unlock)", () => {
    claimGreeting();
    expect(getGreeting()).toBe("idle");
  });

  it("is taken at most once per sign-in, however often Home asks", () => {
    armGreeting();
    claimGreeting();
    claimGreeting();
    expect(getGreeting()).toBe("showing");
    endGreeting();
    claimGreeting();
    expect(getGreeting()).toBe("idle");
  });

  it("survives the sign-in and second-factor screens", () => {
    armGreeting();
    noteScreen("/sign-in");
    noteScreen("/mfa");
    noteScreen("/");
    expect(getGreeting()).toBe("pending");
  });

  it.each(["/transaction/abc", "/notifications", "/pay/1"])("is dropped when %s comes first", (path) => {
    armGreeting();
    noteScreen(path);
    claimGreeting();
    expect(getGreeting()).toBe("idle");
  });
});

describe("Fold", () => {
  afterEach(() => {
    delete process.env.EXPO_PUBLIC_FOLD_ENABLED;
  });

  it.each(["welcome", "spending-review", "guide", "seated", "thinking"] as const)(
    "draws the %s still, hidden from screen readers",
    async (pose) => {
      await render(<FoldFigure pose={pose} height={80} />);
      expect(screen.queryByTestId(`fold-${pose}`)).toBeNull();
      expect(screen.getByTestId(`fold-${pose}`, { includeHiddenElements: true })).toBeTruthy();
    },
  );

  it("can be switched off on its own", async () => {
    process.env.EXPO_PUBLIC_FOLD_ENABLED = "false";
    await render(<FoldFigure pose="welcome" height={80} />);
    expect(screen.queryByTestId("fold-welcome", { includeHiddenElements: true })).toBeNull();
  });

  it("can be hidden by the server while the app is open", async () => {
    await render(<FoldFigure pose="guide" height={64} />);
    await act(async () => setFoldAllowedByServer(false));
    expect(screen.queryByTestId("fold-guide", { includeHiddenElements: true })).toBeNull();
    await act(async () => setFoldAllowedByServer(true));
    expect(screen.getByTestId("fold-guide", { includeHiddenElements: true })).toBeTruthy();
  });

  it("stays off warnings, money, access and membership messages", () => {
    for (const key of ["budget.exceeded", "budget.threshold", "transaction.large", "member.joined", "member.removed", "goal.contribution", "integration.webhook_failing", "insight.forecast_update", "toString"]) {
      expect([key, foldPoseForNotification(key)]).toEqual([key, null]);
    }
  });
});

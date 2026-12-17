import { redirectSystemPath } from "@/app/+native-intent";
import { pendingNativeAction, takePendingNativeAction } from "@/features/native-actions/routes";
import { deliverShortcutReturn, onShortcutReturn, shortcutOutcome } from "../shortcut-return";

beforeEach(() => { takePendingNativeAction(); });

describe("shortcutOutcome", () => {
  it.each([
    ["oneledger://shortcuts/done", "done"],
    ["oneledger:///shortcuts/cancelled", "cancelled"],
    ["oneledger://shortcuts/cancelled?x=1", "cancelled"],
    ["oneledger://shortcuts/failed?errorMessage=Couldn%27t%20run&errorCode=2", "failed"],
    ["oneledger://shortcuts", "done"],
    ["/shortcuts/failed", "failed"],
    ["exp://127.0.0.1:8081/--/shortcuts/done", "done"],
  ])("reads %s", (link, outcome) => expect(shortcutOutcome(link)).toBe(outcome));

  it.each(["oneledger://wallets", "oneledger://shortcuts/other", "https://shortcuts/done", "oneledger://pair?c=shortcuts/done", "oneledger://actions/pay", ""])(
    "ignores %s", (link) => expect(shortcutOutcome(link)).toBeNull());
});

describe("the link Shortcuts opens", () => {
  it("is handed to the open setup screen and navigates nowhere", () => {
    const heard = jest.fn();
    const stop = onShortcutReturn(heard);
    expect(redirectSystemPath({ path: "oneledger://shortcuts/failed?errorMessage=x", initial: false })).toBeNull();
    expect(heard).toHaveBeenCalledWith("failed");
    // Nothing left behind to navigate later either: that is what rebuilt the screen on step 1.
    expect(pendingNativeAction()).toBeNull();
    stop();
    expect(deliverShortcutReturn("done")).toBe(false);
  });

  it("opens setup over Home when iOS had closed the app", () => {
    expect(redirectSystemPath({ path: "oneledger://shortcuts/done", initial: true })).toBe("/");
    expect(pendingNativeAction()).toBe("/shortcuts");
  });

  it("leaves every other link to the opener", () => {
    const heard = jest.fn();
    const stop = onShortcutReturn(heard);
    expect(redirectSystemPath({ path: "oneledger://wallets", initial: false })).toBeNull();
    expect(pendingNativeAction()).toBe("/wallets");
    expect(heard).not.toHaveBeenCalled();
    stop();
  });
});

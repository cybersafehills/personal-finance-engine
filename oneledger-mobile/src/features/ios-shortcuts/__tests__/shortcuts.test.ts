import {
  automationSteps,
  builtInAutomationSupported,
  connectPhase,
  iosGuideStepNumber,
  runShortcutUrl,
} from "../shortcuts";

describe("runShortcutUrl", () => {
  it("matches the web wizard's URL and never uses + for spaces", () => {
    const url = runShortcutUrl("olp_ABCD1234567890abcdefgh");
    expect(url).toBe(
      "shortcuts://run-shortcut?name=OneLedger%20Capture&input=text&text=olp_ABCD1234567890abcdefgh",
    );
    expect(url).not.toContain("+");
  });
  it("encodes anything unsafe in the input", () => {
    expect(runShortcutUrl("a b&c")).toContain("text=a%20b%26c");
  });
  it("asks Shortcuts to come back after success, cancel or error, and to say which", () => {
    expect(runShortcutUrl("oneledger:test", { done: "oneledger://shortcuts/done", cancelled: "oneledger://shortcuts/cancelled", failed: "oneledger://shortcuts/failed" })).toBe(
      "shortcuts://x-callback-url/run-shortcut?name=OneLedger%20Capture&input=text&text=oneledger%3Atest" +
        "&x-success=oneledger%3A%2F%2Fshortcuts%2Fdone&x-cancel=oneledger%3A%2F%2Fshortcuts%2Fcancelled&x-error=oneledger%3A%2F%2Fshortcuts%2Ffailed",
    );
  });
});

describe("connectPhase", () => {
  const now = Date.parse("2026-11-14T10:00:00Z");
  it("follows the server status", () => {
    expect(connectPhase("consumed", "2026-11-14T10:05:00Z", now)).toBe("connected");
    expect(connectPhase("expired", "2026-11-14T10:05:00Z", now)).toBe("expired");
    expect(connectPhase("cancelled", null, now)).toBe("expired");
    expect(connectPhase("pending", "2026-11-14T10:05:00Z", now)).toBe("waiting");
  });
  it("treats a pending code past its expiry as expired", () => {
    expect(connectPhase("pending", "2026-11-14T09:59:59Z", now)).toBe("expired");
    expect(connectPhase(null, "2026-11-14T10:00:00Z", now)).toBe("expired");
  });
  it("a consumed code stays connected even after the expiry time", () => {
    expect(connectPhase("consumed", "2026-11-14T09:00:00Z", now)).toBe("connected");
  });
  it("waits when nothing is known yet", () => {
    expect(connectPhase(null, null, now)).toBe("waiting");
  });
});

describe("builtInAutomationSupported", () => {
  it("is true from iOS 27 and false before", () => {
    expect(builtInAutomationSupported("27.0")).toBe(true);
    expect(builtInAutomationSupported("28.1.2")).toBe(true);
    expect(builtInAutomationSupported("26.4")).toBe(false);
    expect(builtInAutomationSupported(17)).toBe(false);
  });
  it("treats an unknown version (browser preview) as supported", () => {
    expect(builtInAutomationSupported(undefined)).toBe(true);
    expect(builtInAutomationSupported("web")).toBe(true);
  });
});

describe("guide content", () => {
  it("has three steps", () => {
    expect(iosGuideStepNumber("add")).toBe(1);
    expect(iosGuideStepNumber("turnOn")).toBe(3);
  });
  it.each([27, 26])("matches RWF and passes the message on iOS %i", (version) => {
    const text = automationSteps(version).join(" ");
    expect(text).toContain("RWF");
    expect(text).toContain("OneLedger Capture");
    expect(text).toContain("Input");
    expect(text).not.toContain("Leave Sender empty");
  });
  it("turns confirmation off in each layout's own words", () => {
    expect(automationSteps(27).join(" ")).toContain("Confirm Before Run** off");
    expect(automationSteps(26).join(" ")).toContain("Run Immediately");
  });
});

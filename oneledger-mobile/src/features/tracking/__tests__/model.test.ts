import { androidConsoleModel, iosConsoleModel } from "../model";

const NOW = Date.parse("2026-12-02T12:00:00Z");
const active = (lastUsedAtIso: string | null, createdAtIso = "2026-12-01T12:00:00Z") =>
  ({ status: "active" as const, createdAtIso, lastUsedAtIso });

describe("iPhone console", () => {
  it("checks first, and says so when it cannot", () => {
    expect(iosConsoleModel(null, false).status).toBe("Checking…");
    expect(iosConsoleModel(null, true)).toMatchObject({ tone: "attention", status: "Can’t check" });
  });
  it("invites an iPhone that is not set up", () => {
    expect(iosConsoleModel({ device: null, finished: false, now: NOW }, false)).toMatchObject({ tone: "neutral", status: "Not set up", action: "Set up", route: "/shortcuts" });
  });
  it("is not on until the last step is done, even if the setup test was heard", () => {
    const model = iosConsoleModel({ device: active("2026-12-02T11:59:00Z"), finished: false, now: NOW }, false);
    expect(model).toMatchObject({ tone: "attention", status: "Almost done", action: "Finish setup" });
  });
  it("asks for action only when there is something to do", () => {
    const todo = (m: ReturnType<typeof iosConsoleModel>) => m.cta;
    expect(todo(iosConsoleModel({ device: null, finished: false, now: NOW }, false))).toBe(true);
    expect(todo(iosConsoleModel({ device: active("2026-12-02T11:59:00Z"), finished: false, now: NOW }, false))).toBe(true);
    expect(todo(iosConsoleModel({ device: active("2026-12-02T11:59:00Z"), finished: true, now: NOW }, false))).toBe(false);
    expect(todo(iosConsoleModel(null, false))).toBe(false);
    expect(androidConsoleModel({ state: "active" }, false).cta).toBe(false);
    expect(androidConsoleModel({ state: "permission_required" }, false).cta).toBe(true);
  });
  it("is on when finished and heard from lately", () => {
    expect(iosConsoleModel({ device: active("2026-12-02T11:59:00Z"), finished: true, now: NOW }, false)).toMatchObject({ tone: "positive", status: "On", action: "View" });
  });
  it("waits for a first message, without calling a quiet phone broken", () => {
    expect(iosConsoleModel({ device: active(null), finished: true, now: NOW }, false)).toMatchObject({ tone: "neutral", status: "On" });
  });
  it("flags a phone that has been quiet or disconnected", () => {
    expect(iosConsoleModel({ device: active("2026-11-01T00:00:00Z"), finished: true, now: NOW }, false)).toMatchObject({ tone: "attention", status: "Quiet" });
    expect(iosConsoleModel({ device: { ...active(null), status: "revoked" }, finished: true, now: NOW }, false)).toMatchObject({ tone: "attention", status: "Off", action: "Set up again" });
  });
});

describe("Android console", () => {
  it("sends a phone that needs setup or permission into the setup flow", () => {
    expect(androidConsoleModel({ state: "setup_required" }, false)).toMatchObject({ status: "Not set up", action: "Set up", route: "/connect" });
    expect(androidConsoleModel({ state: "permission_required" }, false)).toMatchObject({ tone: "attention", action: "Fix this", route: "/connect" });
    expect(androidConsoleModel({ state: "reauthentication_required" }, false)).toMatchObject({ action: "Connect again", route: "/connect" });
  });
  it("shows a working phone as on and opens its status", () => {
    expect(androidConsoleModel({ state: "active" }, false)).toMatchObject({ tone: "positive", status: "Working", action: "View", route: "/capture" });
  });
  it("keeps the entry reachable when status cannot load", () => {
    expect(androidConsoleModel(null, true)).toMatchObject({ tone: "attention", route: "/capture" });
    expect(androidConsoleModel(null, false).status).toBe("Checking…");
  });
});

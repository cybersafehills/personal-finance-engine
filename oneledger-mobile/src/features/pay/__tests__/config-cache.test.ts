import { getPayConfigCache, getPayConfigForDisplay, getShownPayConfig, rememberPayConfig, setPayConfigScope } from "../config-cache";
import { parseConfigResponse } from "../parse";

const good = parseConfigResponse(200, { ok: true, config: { pay: true, phoneVerification: true } });
const transient = { ok: false as const, reason: "error" as const, message: "offline" };

test("last good flags survive a transient failure but not an authoritative refusal", () => {
  const generation = setPayConfigScope("user-a:space-a");
  rememberPayConfig(good, generation);
  expect(rememberPayConfig(transient, generation)).toMatchObject({ ok: true, phoneVerification: true, pay: true });
  rememberPayConfig({ ok: false, reason: "unauthorized", message: "sign in" }, generation);
  expect(getPayConfigCache()).toBeNull();
});

test("a response from an old account cannot replace the current scope", () => {
  const old = setPayConfigScope("user-a:space-b");
  const current = setPayConfigScope("user-b:space-b");
  rememberPayConfig(good, old);
  expect(getPayConfigCache()).toBeNull();
  rememberPayConfig(good, current);
  expect(getPayConfigCache()?.pay).toBe(true);
});

describe("what the app is drawn from", () => {
  const minimal = parseConfigResponse(200, { ok: true, config: { pay: true, appExperience: true } });

  test("outlives the five-minute cache and failed requests: the cause of the Classic flash", () => {
    jest.useFakeTimers();
    try {
      const generation = setPayConfigScope("user-c:space-c");
      rememberPayConfig(minimal, generation);
      jest.advanceTimersByTime(6 * 60_000);
      expect(getPayConfigCache()).toBeNull();
      expect(rememberPayConfig(transient, generation)).toMatchObject({ ok: false });
      rememberPayConfig({ ok: false, reason: "unauthorized", message: "sign in" }, generation);
      expect(getShownPayConfig()?.config).toMatchObject({ pay: true, appExperience: true });
      expect(getPayConfigForDisplay()).toMatchObject({ pay: true });
    } finally { jest.useRealTimers(); }
  });

  test("changes when the server says so, and belongs to one person and Space", () => {
    const generation = setPayConfigScope("user-d:space-d");
    expect(getShownPayConfig()).toBeNull();
    rememberPayConfig(minimal, generation);
    rememberPayConfig(parseConfigResponse(200, { ok: true, config: { pay: false, appExperience: false } }), generation);
    expect(getShownPayConfig()?.config).toMatchObject({ pay: false, appExperience: false });
    setPayConfigScope("user-e:space-d");
    expect(getShownPayConfig()).toBeNull();
  });

  test("a page that wasn't found is not an answer once the server has given one", () => {
    const generation = setPayConfigScope("user-f:space-f");
    const missing = parseConfigResponse(404, null);
    expect(missing).toMatchObject({ ok: false, reason: "unavailable" });
    rememberPayConfig(minimal, generation);
    rememberPayConfig(missing, generation);
    expect(getShownPayConfig()?.config).toMatchObject({ pay: true, appExperience: true });
    // Never answered here: Pay stays off until it is.
    const fresh = setPayConfigScope("user-g:space-f");
    rememberPayConfig(missing, fresh);
    expect(getShownPayConfig()).toEqual({ config: null });
  });
});

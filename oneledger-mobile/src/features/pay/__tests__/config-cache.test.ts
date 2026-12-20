import { getPayConfigCache, rememberPayConfig, setPayConfigScope } from "../config-cache";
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

import { assertEquals } from "jsr:@std/assert@1";
import {
  isHeldAccount,
  isPrelaunchHoldActive,
  isPrelaunchHoldConfigured,
  mustStayOnCountdown,
} from "./prelaunch.ts";

const on = { PRELAUNCH_HOLD_ENABLED: "true" };

Deno.test("hold is active only while flagged on and nobody has launched", () => {
  assertEquals(isPrelaunchHoldActive(false, on), true);
  assertEquals(isPrelaunchHoldActive(true, on), false, "the launch switch ends it");
  assertEquals(isPrelaunchHoldActive(false, {}), false);
  assertEquals(isPrelaunchHoldActive(false, { PRELAUNCH_HOLD_ENABLED: "1" }), false);
});

Deno.test("there is no date: the hold never lifts by itself", () => {
  assertEquals(isPrelaunchHoldActive(false, { ...on, PRELAUNCH_LAUNCH_AT: "2020-01-01T00:00:00Z" }), true);
  assertEquals(isPrelaunchHoldConfigured(on), true);
  assertEquals(isPrelaunchHoldConfigured({}), false);
});

Deno.test("only stamped accounts are held", () => {
  assertEquals(isHeldAccount({ prelaunch_hold: true }), true);
  assertEquals(isHeldAccount({ prelaunch_hold: "true" }), false);
  assertEquals(isHeldAccount(null), false);
});

Deno.test("a held account stays on the page only while the hold is active", () => {
  assertEquals(mustStayOnCountdown({ prelaunch_hold: true }, false, on), true);
  assertEquals(mustStayOnCountdown({}, false, on), false, "existing accounts keep working");
  assertEquals(mustStayOnCountdown({ prelaunch_hold: true }, false, {}), false);
  assertEquals(mustStayOnCountdown({ prelaunch_hold: true }, true, on), false);
});

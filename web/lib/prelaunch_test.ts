import { assertEquals } from "jsr:@std/assert@1";
import {
  isHeldAccount,
  isPrelaunchHoldActive,
  isPrelaunchHoldConfigured,
  isSignInHeld,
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

const holding = () => Promise.resolve(true);
const notHolding = () => Promise.resolve(false);
const never = () => Promise.reject(new Error("must not be asked"));
const unconfirmed = { ok: false as const, error: "Email not confirmed" };

Deno.test("a confirmed account without the flag signs in to the app during the hold (App Review)", async () => {
  for (const appMetadata of [{}, null, { provider: "email" }, { prelaunch_hold: false }]) {
    assertEquals(await isSignInHeld({ ok: true, appMetadata }, never, holding), false);
  }
});

Deno.test("an account made on the website is held in the app, confirmed or not", async () => {
  assertEquals(await isSignInHeld({ ok: true, appMetadata: { prelaunch_hold: true } }, never, holding), true);
  assertEquals(await isSignInHeld(unconfirmed, () => Promise.resolve(true), holding), true);
});

Deno.test("an app sign-up that still owes its code is not told the app is closed", async () => {
  assertEquals(await isSignInHeld(unconfirmed, () => Promise.resolve(false), holding), false);
});

Deno.test("a failed lookup holds; a wrong password, or no hold, never looks", async () => {
  assertEquals(await isSignInHeld(unconfirmed, () => Promise.reject(new Error("down")), holding), true);
  assertEquals(await isSignInHeld({ ok: false, error: "Invalid login credentials" }, never, holding), false);
  assertEquals(await isSignInHeld(unconfirmed, never, notHolding), false);
  assertEquals(await isSignInHeld(unconfirmed, never, notHolding), false);
});

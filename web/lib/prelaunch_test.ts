import { assertEquals } from "jsr:@std/assert@1";
import {
  countdownPhrase,
  countdownTo,
  isHeldAccount,
  isPrelaunchHoldActive,
  isSignInHeld,
  launchAt,
  launchDateLabel,
  mustStayOnCountdown,
} from "./prelaunch.ts";

const on = { PRELAUNCH_HOLD_ENABLED: "true" };
const before = new Date("2026-12-11T10:00:00+02:00");
const after = new Date("2027-01-01T00:00:00+02:00");

Deno.test("hold is active only while flagged on and before launch", () => {
  assertEquals(isPrelaunchHoldActive(on, before), true);
  assertEquals(isPrelaunchHoldActive({}, before), false);
  assertEquals(isPrelaunchHoldActive({ PRELAUNCH_HOLD_ENABLED: "1" }, before), false);
  assertEquals(isPrelaunchHoldActive(on, after), false, "lifts itself at launch");
});

Deno.test("an invalid launch override falls back to the default", () => {
  assertEquals(launchAt({ PRELAUNCH_LAUNCH_AT: "soon" }).toISOString(), "2026-12-31T22:00:00.000Z");
  const custom = { ...on, PRELAUNCH_LAUNCH_AT: "2027-03-01T00:00:00+02:00" };
  assertEquals(isPrelaunchHoldActive(custom, after), true);
});

Deno.test("countdown breaks into days, hours and minutes", () => {
  const c = countdownTo(launchAt({}), before);
  assertEquals(c, { days: 20, hours: 14, minutes: 0, launched: false });
  assertEquals(countdownPhrase(c), "20 days to go");
  assertEquals(countdownPhrase({ days: 1, hours: 0, minutes: 0, launched: false }), "1 day to go");
  assertEquals(countdownPhrase({ days: 0, hours: 5, minutes: 1, launched: false }), "Less than a day to go");
  assertEquals(countdownTo(launchAt({}), after).launched, true);
});

Deno.test("launch date reads the same in every timezone", () => {
  assertEquals(launchDateLabel(launchAt({})), "1 January 2027");
});

Deno.test("only flagged accounts are held, and only while the hold is on", () => {
  assertEquals(isHeldAccount({ prelaunch_hold: true }), true);
  assertEquals(isHeldAccount({ prelaunch_hold: "true" }), false);
  assertEquals(isHeldAccount(null), false);
  assertEquals(mustStayOnCountdown({ prelaunch_hold: true }, on, before), true);
  assertEquals(mustStayOnCountdown({}, on, before), false, "existing accounts keep working");
  assertEquals(mustStayOnCountdown({ prelaunch_hold: true }, {}, before), false);
  assertEquals(mustStayOnCountdown({ prelaunch_hold: true }, on, after), false);
});

const never = () => Promise.reject(new Error("must not be asked"));
const unconfirmed = { ok: false as const, error: "Email not confirmed" };

Deno.test("a confirmed account without the flag signs in to the app during the hold (App Review)", async () => {
  for (const appMetadata of [{}, null, { provider: "email" }, { prelaunch_hold: false }]) {
    assertEquals(await isSignInHeld({ ok: true, appMetadata }, never, on, before), false);
  }
});

Deno.test("an account made on the website is held in the app, confirmed or not", async () => {
  assertEquals(await isSignInHeld({ ok: true, appMetadata: { prelaunch_hold: true } }, never, on, before), true);
  assertEquals(await isSignInHeld(unconfirmed, () => Promise.resolve(true), on, before), true);
});

Deno.test("an app sign-up that still owes its code is not told the app is closed", async () => {
  assertEquals(await isSignInHeld(unconfirmed, () => Promise.resolve(false), on, before), false);
});

Deno.test("a failed lookup holds; a wrong password, or no hold, never looks", async () => {
  assertEquals(await isSignInHeld(unconfirmed, () => Promise.reject(new Error("down")), on, before), true);
  assertEquals(await isSignInHeld({ ok: false, error: "Invalid login credentials" }, never, on, before), false);
  assertEquals(await isSignInHeld(unconfirmed, never, {}, before), false);
  assertEquals(await isSignInHeld(unconfirmed, never, on, after), false);
});

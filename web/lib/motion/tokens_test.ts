import { assertEquals } from "jsr:@std/assert@1";
import {
  clampHoldMs,
  duration,
  gesture,
  holdProgress,
  shouldTick,
  TICKER_MAX_CHARS,
} from "./tokens.ts";

const base = {
  prevText: "1,000 RWF",
  nextText: "1,500 RWF",
  prevIdentity: "w1",
  nextIdentity: "w1",
  enabled: true,
  reduced: false,
};

Deno.test("tokens: scale matches the mobile system", () => {
  assertEquals(duration.micro, 90);
  assertEquals(duration.celebration, 800);
});

Deno.test("ticker: rolls for a real change of the same figure", () => {
  assertEquals(shouldTick(base), true);
});

Deno.test("ticker: never when reduced, disabled, first render or unchanged", () => {
  assertEquals(shouldTick({ ...base, reduced: true }), false);
  assertEquals(shouldTick({ ...base, enabled: false }), false);
  assertEquals(shouldTick({ ...base, prevText: null }), false);
  assertEquals(shouldTick({ ...base, nextText: base.prevText }), false);
});

Deno.test("ticker: never across different wallets", () => {
  assertEquals(shouldTick({ ...base, nextIdentity: "w2" }), false);
});

Deno.test("ticker: skips long strings", () => {
  const long = "1".repeat(TICKER_MAX_CHARS + 1);
  assertEquals(shouldTick({ ...base, nextText: long }), false);
  assertEquals(shouldTick({ ...base, prevText: long }), false);
});

Deno.test("hold: floor and progress clamp", () => {
  assertEquals(clampHoldMs(undefined), gesture.holdMs);
  assertEquals(clampHoldMs(10), gesture.minHoldMs);
  assertEquals(clampHoldMs(NaN), gesture.holdMs);
  assertEquals(clampHoldMs(2000), 2000);
  assertEquals(holdProgress(-5, 1000), 0);
  assertEquals(holdProgress(500, 1000), 0.5);
  assertEquals(holdProgress(5000, 1000), 1);
  assertEquals(holdProgress(100, 0), 0);
});

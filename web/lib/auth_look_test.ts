import { assertEquals } from "jsr:@std/assert@1";
import { AUTH_LOOK_BOOT, lookAt } from "./auth-look.ts";

const at = (h: number, m = 0) => new Date(2026, 11, 17, h, m);

Deno.test("day from 06:00 to 17:59, night from 18:00 to 05:59", () => {
  assertEquals(lookAt(at(5, 59)), "night");
  assertEquals(lookAt(at(6, 0)), "day");
  assertEquals(lookAt(at(12)), "day");
  assertEquals(lookAt(at(17, 59)), "day");
  assertEquals(lookAt(at(18, 0)), "night");
  assertEquals(lookAt(at(0, 0)), "night");
});

Deno.test("the inline first-paint script uses the same hours", () => {
  assertEquals(AUTH_LOOK_BOOT.includes("h>=6&&h<18?'day':'night'"), true);
});

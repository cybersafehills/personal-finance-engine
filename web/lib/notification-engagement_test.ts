import { assertEquals } from "jsr:@std/assert@1";
import {
  DEFAULT_ENGAGEMENT_SETTINGS,
  normaliseTime,
  parseEngagementSettings,
  validateQuietHours,
} from "./notification-engagement.ts";

Deno.test("normaliseTime accepts HH:MM and HH:MM:SS only", () => {
  assertEquals(normaliseTime("21:00"), "21:00");
  assertEquals(normaliseTime("07:05:00"), "07:05");
  assertEquals(normaliseTime("24:00"), null);
  assertEquals(normaliseTime("7:00"), null);
  assertEquals(normaliseTime(null), null);
});

Deno.test("parseEngagementSettings falls back per field and never trusts input", () => {
  assertEquals(parseEngagementSettings(undefined), DEFAULT_ENGAGEMENT_SETTINGS);
  const s = parseEngagementSettings({
    engagement_enabled: false,
    push_privacy: "everything",
    quiet_start: "bad",
    quiet_end: "06:30:00",
    timezone: "",
  });
  assertEquals(s.engagementEnabled, false);
  assertEquals(s.pushPrivacy, "private");
  assertEquals(s.quietStart, "21:00");
  assertEquals(s.quietEnd, "06:30");
  assertEquals(s.timezone, "Africa/Kigali");
});

Deno.test("private is the default lock-screen mode and push is opt-in", () => {
  assertEquals(DEFAULT_ENGAGEMENT_SETTINGS.pushPrivacy, "private");
  assertEquals(DEFAULT_ENGAGEMENT_SETTINGS.engagementPushEnabled, false);
});

Deno.test("validateQuietHours rejects equal and malformed times", () => {
  assertEquals(validateQuietHours("21:00", "07:00"), { ok: true, start: "21:00", end: "07:00" });
  assertEquals(validateQuietHours("21:00", "21:00").ok, false);
  assertEquals(validateQuietHours("9pm", "07:00").ok, false);
});

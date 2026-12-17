import { assertEquals } from "jsr:@std/assert@1";
import { webPathForDestination } from "./notification-destinations.ts";
import { foldPoseForNotificationRow } from "./brand/fold.ts";

Deno.test("known destinations map to fixed in-app paths", () => {
  assertEquals(webPathForDestination("goals"), "/budgets/goals");
  assertEquals(webPathForDestination("notification_prefs"), "/settings/notifications");
});

Deno.test("a URL or an unknown key is not a link", () => {
  assertEquals(webPathForDestination("https://evil.example"), null);
  assertEquals(webPathForDestination("//evil.example"), null);
  assertEquals(webPathForDestination("__proto__"), null);
  assertEquals(webPathForDestination(undefined), null);
});

Deno.test("Fold appears only on approved, Fold-voiced campaign notes", () => {
  assertEquals(foldPoseForNotificationRow("engagement.campaign", { fold: true }), "guide");
  assertEquals(foldPoseForNotificationRow("engagement.campaign", { fold: false }), null);
  assertEquals(foldPoseForNotificationRow("engagement.campaign", null), null);
  // Never for anything else, whatever the metadata claims.
  assertEquals(foldPoseForNotificationRow("member.removed", { fold: true }), null);
  assertEquals(foldPoseForNotificationRow("payment_request.activity", { fold: true }), null);
});

Deno.test("subscription opens Billing & Plan", () => {
  assertEquals(webPathForDestination("subscription"), "/plan");
});

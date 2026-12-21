import { assertEquals } from "jsr:@std/assert@1";
import { isFailed, isPending, settlementBadge } from "./transaction-status.ts";

const label = (status: string, settlement_state: string | null) =>
  settlementBadge({ status, settlement_state })?.label ?? null;

Deno.test("a settled payment has no badge", () => {
  assertEquals(label("success", "settled"), null);
  assertEquals(label("success", null), null);
});

Deno.test("only failed, reversed and cancelled count as failed", () => {
  assertEquals(label("failed", "failed"), "Failed");
  assertEquals(label("success", "reversed"), "Reversed");
  assertEquals(label("cancelled", null), "Cancelled");
  assertEquals(isFailed({ status: "pending", settlement_state: "pending" }), false);
});

Deno.test("pending and unconfirmed are not failures", () => {
  assertEquals(label("pending", "pending"), "Pending");
  assertEquals(label("unknown", "unknown"), "Unconfirmed");
  assertEquals(label("success", "unknown"), "Unconfirmed");
  assertEquals(isPending({ status: "pending" }), true);
});

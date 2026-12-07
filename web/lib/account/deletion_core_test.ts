import { assertEquals } from "jsr:@std/assert@1";
import {
  cancelDeletion,
  parseDeletionCommand,
  scheduleDeletion,
} from "./deletion-core.ts";

function client(message: string | null) {
  const calls: Array<[string, unknown]> = [];
  return {
    calls,
    rpc(fn: string, args?: Record<string, unknown>) {
      calls.push([fn, args]);
      return Promise.resolve({ error: message ? { message } : null });
    },
  };
}

Deno.test("accepts only the two commands", () => {
  assertEquals(parseDeletionCommand({ action: "cancel" }), { action: "cancel" });
  assertEquals(parseDeletionCommand({ action: "schedule" }), {
    action: "schedule",
    reason: "",
  });
  for (
    const bad of [
      null,
      "schedule",
      {},
      { action: "erase" },
      { action: "schedule", reason: 4 },
      { action: "schedule", reason: "x".repeat(501) },
    ]
  ) assertEquals(parseDeletionCommand(bad), null);
});

Deno.test("sends a blank reason as null", async () => {
  const c = client(null);
  assertEquals(await scheduleDeletion(c, "   "), { ok: true });
  assertEquals(c.calls, [["request_account_deletion", { p_reason: null }]]);
});

Deno.test("passes on the shared-Space guard and hides other errors", async () => {
  const guard = "Transfer ownership or remove the other members of your shared Spaces before deleting your account";
  assertEquals(await scheduleDeletion(client(guard), ""), {
    ok: false,
    code: "shared_space_owner",
    error: guard,
  });
  assertEquals(await scheduleDeletion(client("relation x does not exist"), ""), {
    ok: false,
    code: "failed",
    error: "Could not schedule deletion. Try again.",
  });
  assertEquals(await cancelDeletion(client("boom")), {
    ok: false,
    code: "failed",
    error: "Could not cancel. Try again.",
  });
});

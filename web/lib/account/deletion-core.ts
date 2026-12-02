// The request side of account deletion, shared by the web server actions and
// the mobile API so the two cannot drift. No framework imports: unit-tested
// with `deno test`. The rules themselves live in the database functions
// request_account_deletion / cancel_account_deletion.

export const DELETION_REASON_MAX = 500;

export type DeletionCommand =
  | { action: "schedule"; reason: string }
  | { action: "cancel" };

/** The mobile POST body, or null when it is not one of the two commands. */
export function parseDeletionCommand(raw: unknown): DeletionCommand | null {
  if (typeof raw !== "object" || raw === null) return null;
  const body = raw as Record<string, unknown>;
  if (body.action === "cancel") return { action: "cancel" };
  if (body.action !== "schedule") return null;
  const reason = body.reason ?? "";
  if (typeof reason !== "string" || reason.length > DELETION_REASON_MAX) {
    return null;
  }
  return { action: "schedule", reason };
}

type RpcClient = {
  rpc: (
    fn: string,
    args?: Record<string, unknown>,
  ) => PromiseLike<{ error: { message: string } | null }>;
};

export type DeletionOutcome =
  | { ok: true }
  | { ok: false; code: "shared_space_owner" | "failed"; error: string };

export async function scheduleDeletion(
  client: RpcClient,
  reason: string,
): Promise<DeletionOutcome> {
  const { error } = await client.rpc("request_account_deletion", {
    p_reason: reason.trim() || null,
  });
  if (!error) return { ok: true };
  console.error("request_account_deletion failed:", error.message);
  // The function's own guard message is safe and useful; nothing else is.
  return /shared Spaces/i.test(error.message)
    ? { ok: false, code: "shared_space_owner", error: error.message }
    : {
      ok: false,
      code: "failed",
      error: "Could not schedule deletion. Try again.",
    };
}

export async function cancelDeletion(client: RpcClient): Promise<DeletionOutcome> {
  const { error } = await client.rpc("cancel_account_deletion");
  if (!error) return { ok: true };
  console.error("cancel_account_deletion failed:", error.message);
  return { ok: false, code: "failed", error: "Could not cancel. Try again." };
}

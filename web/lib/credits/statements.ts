import "server-only";

import { createStatement } from "../statement-generation";
import type { GenerateOutcome, StatementRequest } from "../statement-types";
import { getActiveWorkspaceId } from "../queries";
import { runWithCredits } from "./server";

/**
 * Creates a statement and charges for it (2027 catalogue: PDF statements are a credit service,
 * included on Business). Used by the web action and the app's API, so no path skips the charge.
 * The client token is the idempotency key: a repeated submit never charges twice, and a deduped
 * result is never charged. A queued (large) statement is charged only when the statement-jobs
 * worker finishes it, and given back if it fails (settleStatementCharge in statement-generation).
 */
export async function createStatementWithCredits(req: StatementRequest): Promise<GenerateOutcome> {
  const workspaceId = await getActiveWorkspaceId();
  if (!workspaceId) return createStatement(req);
  const result = await runWithCredits({
    workspaceId,
    service: "pdf_statement",
    requestKey: req.clientToken,
    run: () => createStatement(req),
    outcome: (r) => (!r.ok ? "failed" : r.deduped ? "duplicate" : r.queued ? "queued" : "delivered"),
  });
  if ("kind" in result && result.kind === "credits") return { ok: false, kind: "invalid_input", message: result.message };
  return result as GenerateOutcome;
}

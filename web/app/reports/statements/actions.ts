"use server";

import { revalidatePath } from "next/cache";
import { isFinancialStatementsEnabled } from "../../../lib/financial-statements";
import { getCreditQuote, runWithCredits } from "../../../lib/credits/server";
import { getActiveWorkspaceId } from "../../../lib/queries";
import type { CreditQuote } from "../../../shared/credits";
import {
  createStatement,
  type DeleteOutcome,
  deleteStatement,
  type GenerateOutcome,
  type PreviewOutcome,
  previewStatement,
  regenerateStatement,
  type StatementRequest,
} from "../../../lib/statement-generation";

// Thin "use server" wrappers over lib/statement-generation.ts. Every
// mutation re-checks the runtime flag (the /reports/statements routes are
// already gated, this is defence in depth) and revalidates the history
// list on success. All authorization + validation lives in the library.

const OFF = {
  ok: false as const,
  kind: "invalid_input" as const,
  message: "Statements aren't available right now.",
};

export async function previewStatementAction(
  req: StatementRequest,
): Promise<PreviewOutcome> {
  if (!isFinancialStatementsEnabled()) return OFF;
  return previewStatement(req);
}

/** What a new statement would cost the caller in the active Space. Null while credits are off. */
export async function statementCreditQuoteAction(): Promise<CreditQuote | null> {
  if (!isFinancialStatementsEnabled()) return null;
  const workspaceId = await getActiveWorkspaceId();
  if (!workspaceId) return null;
  return getCreditQuote(workspaceId, "pdf_statement");
}

export async function createStatementAction(
  req: StatementRequest,
): Promise<GenerateOutcome> {
  if (!isFinancialStatementsEnabled()) return OFF;
  const workspaceId = await getActiveWorkspaceId();
  // A new statement is a credit service (2027 catalogue). The charge is held first, committed only
  // once the statement exists (or is queued), and returned if generation fails. A repeated submit
  // with the same client token reuses the same hold, and a deduped result is never charged.
  const result = workspaceId
    ? await runWithCredits({
      workspaceId,
      service: "pdf_statement",
      requestKey: req.clientToken,
      run: () => createStatement(req),
      delivered: (r) => r.ok && !("deduped" in r && r.deduped),
    })
    : await createStatement(req);
  if ("kind" in result && result.kind === "credits") {
    return { ok: false, kind: "invalid_input", message: result.message };
  }
  if (result.ok) revalidatePath("/reports/statements");
  return result;
}

export async function regenerateStatementAction(
  statementUuid: string,
): Promise<GenerateOutcome> {
  if (!isFinancialStatementsEnabled()) return OFF;
  const result = await regenerateStatement(statementUuid);
  if (result.ok) revalidatePath("/reports/statements");
  return result;
}

export async function deleteStatementAction(
  statementUuid: string,
): Promise<DeleteOutcome> {
  if (!isFinancialStatementsEnabled()) return OFF;
  const result = await deleteStatement(statementUuid);
  if (result.ok) revalidatePath("/reports/statements");
  return result;
}

export async function createStatementPackAction(
  statementIds: string[],
  title: string,
): Promise<
  | { ok: true; id: string; packId: string }
  | { ok: false; error: string }
> {
  if (!isFinancialStatementsEnabled()) {
    return { ok: false, error: "Statements aren't available right now." };
  }
  const { createStatementPack } = await import("../../../lib/statement-pack");
  const result = await createStatementPack({ statementIds, title });
  if (result.ok) revalidatePath("/reports/statements");
  return result;
}

export async function deleteStatementPackAction(
  packUuid: string,
): Promise<{ ok: boolean; error?: string }> {
  if (!isFinancialStatementsEnabled()) {
    return { ok: false, error: "Statements aren't available right now." };
  }
  const { deleteStatementPack } = await import("../../../lib/statement-pack");
  const result = await deleteStatementPack(packUuid);
  if (result.ok) revalidatePath("/reports/statements");
  return result;
}

export async function saveStatementScheduleAction(input: {
  statementType: "standard" | "detailed";
  sourceIds: string[];
  cadence: "weekly" | "monthly" | "quarterly";
  dayOfMonth: number;
  dayOfWeek?: number | null;
  timezone: string;
  deliveryEmail?: string;
}): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  if (!isFinancialStatementsEnabled()) {
    return { ok: false, error: "Statements aren't available right now." };
  }
  const { saveStatementSchedule } = await import(
    "../../../lib/statement-schedule"
  );
  const result = await saveStatementSchedule(input);
  if (result.ok) revalidatePath("/reports/statements");
  return result;
}

export async function uploadProviderStatementAction(
  formData: FormData,
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  if (!isFinancialStatementsEnabled()) {
    return { ok: false, error: "Statements aren't available right now." };
  }
  const { uploadProviderStatement } = await import(
    "../../../lib/provider-statements"
  );
  const result = await uploadProviderStatement(formData);
  if (result.ok) revalidatePath("/reports/statements");
  return result;
}

export async function deleteProviderStatementAction(
  id: string,
): Promise<{ ok: boolean; error?: string }> {
  if (!isFinancialStatementsEnabled()) {
    return { ok: false, error: "Statements aren't available right now." };
  }
  const { deleteProviderStatement } = await import(
    "../../../lib/provider-statements"
  );
  const result = await deleteProviderStatement(id);
  if (result.ok) revalidatePath("/reports/statements");
  return result;
}

export async function deleteStatementScheduleAction(
  scheduleId: string,
): Promise<{ ok: boolean; error?: string }> {
  if (!isFinancialStatementsEnabled()) {
    return { ok: false, error: "Statements aren't available right now." };
  }
  const { deleteStatementSchedule } = await import(
    "../../../lib/statement-schedule"
  );
  const result = await deleteStatementSchedule(scheduleId);
  if (result.ok) revalidatePath("/reports/statements");
  return result;
}

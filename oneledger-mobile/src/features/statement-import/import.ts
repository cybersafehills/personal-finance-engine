import { File } from "expo-file-system";

import { supabase } from "@/api/supabase";
import { getMessages } from "@/i18n/messages";
import { loadSharedSources, type SharedSource } from "@/features/sharing/sharing";
import { parseCsv, type ParsedCsv } from "../../../../web/shared/csv";
import type { NormalizedStatementRow } from "../../../../web/shared/statement-import";

// The app's version of the web's CSV statement import. The file is read on the
// phone; only the rows shown in the preview's format are sent, and the database
// function import_statement_transactions checks ownership and skips lines it
// has already imported.

/** Same per-import ceiling as the web. */
export const MAX_ROWS = 5000;
const MAX_BYTES = 2 * 1024 * 1024;
// Phones and mail apps label CSV files in several ways.
const CSV_TYPES = ["text/csv", "text/comma-separated-values", "application/csv", "application/vnd.ms-excel", "text/plain"];

export type PickResult =
  | { kind: "picked"; name: string; parsed: ParsedCsv }
  | { kind: "cancelled" }
  | { kind: "problem"; message: string };

export async function pickStatement(): Promise<PickResult> {
  try {
    const picked = await File.pickFileAsync({ mimeTypes: CSV_TYPES });
    if (picked.canceled) return { kind: "cancelled" };
    const file = picked.result;
    if (/\.(pdf|xlsx?)$/i.test(file.name)) return { kind: "problem", message: getMessages().planning.importStatement.csvOnly };
    if ((file.size ?? 0) > MAX_BYTES) return { kind: "problem", message: getMessages().planning.importStatement.tooLarge };
    const parsed = parseCsv(await file.text());
    if (parsed.headers.length === 0 || parsed.rows.length === 0) return { kind: "problem", message: getMessages().planning.importStatement.noHeader };
    return { kind: "picked", name: file.name, parsed };
  } catch {
    return { kind: "problem", message: getMessages().planning.importStatement.openFailed };
  }
}

/**
 * The accounts a statement can go into. The account made during setup has no source yet, so the
 * server adds it first. If that fails, an account may be missing: never say there is none.
 */
export async function loadImportAccounts(): Promise<SharedSource[]> {
  if (!supabase) throw new Error("not configured");
  const { error } = await supabase.rpc("prepare_personal_import_accounts");
  const sources = await loadSharedSources();
  if (error && !sources.some((s) => s.currency === "RWF")) throw new Error("accounts not ready");
  return sources;
}

export type ImportResult =
  | { ok: true; created: number; flagged: number; skipped: number }
  | { ok: false; message: string };

// A lost connection does not say whether the rows were saved. Saying it is safe
// to repeat is true only for the same settings: the database skips a line it has
// already imported with the same values.
const unsure = () => getMessages().planning.importStatement.unsure;

export async function importRows(sourceId: string, rows: NormalizedStatementRow[]): Promise<ImportResult> {
  const words = getMessages().planning.importStatement;
  if (!supabase) return { ok: false, message: words.notConnected };
  if (!sourceId) return { ok: false, message: words.whichAccount };
  if (rows.length === 0) return { ok: false, message: words.noImportable };
  if (rows.length > MAX_ROWS) return { ok: false, message: words.tooManyRows(rows.length, MAX_ROWS) };
  try {
    const { data, error } = await supabase.rpc("import_statement_transactions", { p_financial_source_id: sourceId, p_rows: rows });
    if (error) {
      if (/your own accounts/i.test(error.message)) return { ok: false, message: words.ownAccounts };
      if (/franc accounts/i.test(error.message)) return { ok: false, message: words.francOnly };
      if (/not linked to an account/i.test(error.message)) return { ok: false, message: words.notLinked };
      return { ok: false, message: unsure() };
    }
    const result = (data ?? {}) as Record<string, unknown>;
    return { ok: true, created: Number(result.created ?? 0), flagged: Number(result.flagged_possible_duplicate ?? 0), skipped: Number(result.skipped ?? 0) };
  } catch {
    return { ok: false, message: unsure() };
  }
}

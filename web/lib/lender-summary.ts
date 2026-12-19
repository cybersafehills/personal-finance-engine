import "server-only";

import { completeRows } from "./all-rows";
import { buildEffectiveMap, type CounterpartyRef, resolveCounterparty } from "./counterparties/effective";
import { getCreditQuote, runWithCredits } from "./credits/server";
import { isLenderSummaryEnabled } from "./lender-summary-flag";
import {
  computeLenderFigures,
  isLenderSummaryMonths,
  type LenderFact,
  type LenderFigures,
  type LenderPeriod,
  type LenderSummaryMonths,
  parseLenderFigures,
  resolveLenderPeriod,
  totalBalance,
} from "./lender-summary-math";
import { renderLenderSummaryPdf } from "./lender-summary-pdf";
import { ownAccountTransactionIds } from "./own-accounts";
import { getActiveWorkspace, getActiveWorkspaceId, type WorkspaceSummary } from "./queries";
import { supabaseServer } from "./supabase-server";
import { supabaseSession } from "./supabase-session-server";
import { isValidReportTimezone } from "./timezones";
import { linkedTransferIdSet } from "./transfer-exclusion";
import type { CreditQuote } from "../shared/credits";

// Lender summary: the "specialized financial report" (credits service `specialized_report`).
// A factual PDF for a loan or rental application, built only from the Space's recorded
// transactions (lib/lender-summary-math.ts has the rules). Never AI, never estimated.
//
// Authorization: every READ goes through the caller's session (RLS), exactly like statements.
// The row is INSERTED by the service role (lender_summaries grants authenticated no INSERT), only
// after this module has checked that the caller is an active, non-viewer member of the active
// Space, and only inside the credit charge. `figures` holds every number the PDF shows; the PDF is
// rendered from it at download time, so a download always shows exactly what was charged for.

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** More rows than this in one period is refused rather than summarised from a partial read. */
const MAX_FACTS = 20_000;

export type LenderSummaryErrorKind =
  | "unavailable"
  | "not_signed_in"
  | "no_workspace"
  | "forbidden_role"
  | "invalid_input"
  | "no_transactions"
  | "too_large"
  | "query_failed"
  | "persist_failed"
  | "credits";

export type LenderSummaryOutcome =
  | { ok: true; id: string; deduped: boolean }
  | { ok: false; kind: LenderSummaryErrorKind; message: string };

const MESSAGES: Record<Exclude<LenderSummaryErrorKind, "credits">, string> = {
  unavailable: "Lender summaries aren't available right now.",
  not_signed_in: "You are not signed in.",
  no_workspace: "We couldn't determine your Space.",
  forbidden_role: "Viewers can't create lender summaries in this Space.",
  invalid_input: "That request wasn't valid.",
  no_transactions: "No income or spending was recorded in this Space for that period.",
  too_large: "This period has too many transactions for one summary. Choose a shorter period.",
  query_failed: "We couldn't read your transactions just now. Nothing was charged. Please try again.",
  persist_failed: "We couldn't save the summary. Nothing was charged. Please try again.",
};

const fail = (kind: Exclude<LenderSummaryErrorKind, "credits">): LenderSummaryOutcome => ({
  ok: false,
  kind,
  message: MESSAGES[kind],
});

type Session = Awaited<ReturnType<typeof supabaseSession>>;
type Context = {
  session: Session;
  userId: string;
  workspace: WorkspaceSummary;
  currency: string;
  timezone: string;
};

/** The signed-in caller in the active Space, refused for viewers (role is from an active membership). */
type Failure = Extract<LenderSummaryOutcome, { ok: false }>;

async function resolveContext(): Promise<{ ok: true; ctx: Context } | Failure> {
  const session = await supabaseSession();
  const { data: { user } } = await session.auth.getUser();
  if (!user) return fail("not_signed_in") as Failure;
  const workspace = await getActiveWorkspace();
  if (!workspace) return fail("no_workspace") as Failure;
  if (workspace.role === "viewer") return fail("forbidden_role") as Failure;

  const [{ data: ws }, { data: profile }] = await Promise.all([
    session.from("workspaces").select("default_currency").eq("id", workspace.id).maybeSingle(),
    session.from("profiles").select("timezone").eq("id", user.id).maybeSingle(),
  ]);
  const raw = typeof ws?.default_currency === "string" ? ws.default_currency.trim().toUpperCase() : "";
  const currency = /^[A-Z]{3}$/.test(raw) ? raw : "RWF";
  const tz = typeof profile?.timezone === "string" ? profile.timezone : "";
  const timezone = isValidReportTimezone(tz) ? tz : "Africa/Kigali";
  return { ok: true, ctx: { session, userId: user.id, workspace, currency, timezone } };
}

// ---------------------------------------------------------------------------
// Reads (session client, RLS)
// ---------------------------------------------------------------------------

type TxnRow = {
  id: string;
  occurred_at: string;
  direction: "in" | "out" | "neutral";
  principal_effect_rwf: number | string | null;
  fee_effect_rwf: number | string | null;
  currency: string;
  counterparty_id: string | null;
  counterparty_name: string | null;
  financial_source_id: string | null;
};

const TXN_COLUMNS =
  "id, occurred_at, direction, principal_effect_rwf, fee_effect_rwf, currency, counterparty_id, counterparty_name, financial_source_id";

async function fetchFacts(ctx: Context, period: LenderPeriod): Promise<TxnRow[]> {
  return completeRows<TxnRow>((after) =>
    ctx.session.from("transactions").select(TXN_COLUMNS)
      .eq("workspace_id", ctx.workspace.id)
      .eq("settlement_state", "settled")
      .neq("dedupe_state", "merged")
      .gte("occurred_at", period.periodStartUtc.toISOString())
      .lt("occurred_at", period.periodEndUtc.toISOString())
      .gt("id", after).order("id").limit(1000), MAX_FACTS);
}

/**
 * Both legs of every confirmed transfer link plus every transaction with a counterparty marked as
 * the person's own account: the same exclusion set Reports (fetchSettledTransactions) and Insights
 * (fetchInsightFacts) use. A failed read throws; a summary is never inflated by a missed lookup.
 */
async function fetchOwnTransferIds(ctx: Context): Promise<Set<string>> {
  const links = await completeRows<{ id: string; out_transaction_id: string; in_transaction_id: string }>((after) =>
    ctx.session.from("transfer_links").select("id,out_transaction_id,in_transaction_id")
      .eq("workspace_id", ctx.workspace.id).eq("status", "linked").gt("id", after).order("id").limit(1000)
  );
  const own = await ownAccountTransactionIds(ctx.session, ctx.workspace.id, { strict: true });
  return new Set([...linkedTransferIdSet(links), ...own]);
}

async function fetchCounterparties(ctx: Context) {
  const rows = await completeRows<CounterpartyRef>((after) =>
    ctx.session.from("counterparties").select("id,display_name,merged_into_id")
      .eq("workspace_id", ctx.workspace.id).gt("id", after).order("id").limit(1000)
  );
  return buildEffectiveMap(rows);
}

/** The accounts of this Space in its main currency: owned (personal Space) or actively linked (shared Space). */
async function fetchSpaceSourceIds(ctx: Context): Promise<string[]> {
  let ids: string[] = [];
  if (ctx.workspace.kind === "personal") {
    const { data, error } = await ctx.session.from("financial_sources").select("id, currency").eq("owner_user_id", ctx.userId);
    if (error) throw new Error(error.message);
    return ((data ?? []) as { id: string; currency: string }[]).filter((s) => s.currency === ctx.currency).map((s) => s.id);
  }
  const { data: links, error } = await ctx.session.from("source_space_links").select("financial_source_id")
    .eq("workspace_id", ctx.workspace.id).eq("status", "active");
  if (error) throw new Error(error.message);
  ids = Array.from(new Set(((links ?? []) as { financial_source_id: string }[]).map((l) => l.financial_source_id)));
  if (ids.length === 0) return [];
  const { data, error: srcError } = await ctx.session.from("financial_sources").select("id, currency").in("id", ids);
  if (srcError) throw new Error(srcError.message);
  return ((data ?? []) as { id: string; currency: string }[]).filter((s) => s.currency === ctx.currency).map((s) => s.id);
}

/**
 * The provider-reported balance immediately before `instant` for one account, or null. Same query
 * as statement-generation.ts fetchBalanceBefore, and it reads the raw column on purpose: a
 * household row carries no balance there (migration 20270204000000), so a household summary,
 * readable by every member, never discloses one.
 */
async function balanceBefore(ctx: Context, instant: Date, sourceId: string): Promise<number | null> {
  const { data, error } = await ctx.session.from("transactions").select("balance_after_rwf")
    .eq("workspace_id", ctx.workspace.id)
    .eq("settlement_state", "settled")
    .neq("dedupe_state", "merged")
    .eq("financial_source_id", sourceId)
    .not("balance_after_rwf", "is", null)
    .lt("occurred_at", instant.toISOString())
    .order("occurred_at", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error || !data || data.balance_after_rwf === null) return null;
  const n = Number(data.balance_after_rwf);
  return Number.isSafeInteger(n) ? n : null;
}

/**
 * Opening and closing balance of the whole Space: the sum over every main-currency account, or
 * null ("not available") when any one of them is unknown, or when a transaction in the period has
 * no account at all. Never a total of some of the accounts.
 */
async function spaceBalances(ctx: Context, period: LenderPeriod, rows: TxnRow[]) {
  const none = { opening: null, closing: null };
  if (rows.some((r) => r.currency === ctx.currency && !r.financial_source_id)) return none;
  const ids = await fetchSpaceSourceIds(ctx);
  if (ids.length === 0) return none;
  const opening = totalBalance(await Promise.all(ids.map((id) => balanceBefore(ctx, period.periodStartUtc, id))));
  const closing = totalBalance(await Promise.all(ids.map((id) => balanceBefore(ctx, period.periodEndUtc, id))));
  return { opening, closing };
}

// ---------------------------------------------------------------------------
// Generate (runs inside the credit charge)
// ---------------------------------------------------------------------------

async function findExisting(workspaceId: string, clientToken: string): Promise<string | null> {
  const { data } = await supabaseServer().from("lender_summaries").select("id")
    .eq("workspace_id", workspaceId).eq("client_token", clientToken).maybeSingle();
  return (data?.id as string | undefined) ?? null;
}

async function generate(ctx: Context, months: LenderSummaryMonths, clientToken: string): Promise<LenderSummaryOutcome> {
  // Idempotency: the same request returns the stored summary; it is never recomputed or re-charged.
  const existing = await findExisting(ctx.workspace.id, clientToken);
  if (existing) return { ok: true, id: existing, deduped: true };

  const now = new Date();
  const period = resolveLenderPeriod(months, ctx.timezone, now);

  let figures: LenderFigures;
  try {
    const [rows, excluded, people] = await Promise.all([
      fetchFacts(ctx, period),
      fetchOwnTransferIds(ctx),
      fetchCounterparties(ctx),
    ]);
    const facts: LenderFact[] = rows.map((r) => {
      const cp = resolveCounterparty(r.counterparty_id, r.counterparty_name, people);
      return {
        id: r.id,
        occurredAt: new Date(r.occurred_at).toISOString(),
        direction: r.direction,
        principalEffectMinor: Number(r.principal_effect_rwf ?? 0),
        feeEffectMinor: Number(r.fee_effect_rwf ?? 0),
        currency: r.currency,
        counterpartyId: cp.counterpartyId,
        counterpartyName: cp.counterpartyName,
      };
    });
    // Only rows that are counted must be whole minor units; a row in another currency (which may
    // carry cents) or an own-wallet transfer is left out anyway.
    if (facts.some((f) =>
      f.currency === ctx.currency && !excluded.has(f.id) &&
      (!Number.isSafeInteger(f.principalEffectMinor) || !Number.isSafeInteger(f.feeEffectMinor))
    )) {
      return fail("query_failed");
    }
    const balances = await spaceBalances(ctx, period, rows);
    figures = computeLenderFigures({
      facts,
      period,
      currency: ctx.currency,
      spaceName: ctx.workspace.name,
      excludedIds: excluded,
      openingBalanceMinor: balances.opening,
      closingBalanceMinor: balances.closing,
      generatedAt: now,
    });
  } catch (e) {
    // completeRows throws this past its cap (MAX_FACTS transactions in the period).
    if (e instanceof RangeError && e.message === "financial_coverage_exceeded") return fail("too_large");
    console.error("lender summary: read failed:", (e as Error).message);
    return fail("query_failed");
  }
  // Refuse (and so never charge) a summary with no income and no spending at all.
  if (figures.totals.incomeMinor === 0 && figures.totals.spendingMinor === 0) return fail("no_transactions");

  const { data, error } = await supabaseServer().from("lender_summaries").insert({
    workspace_id: ctx.workspace.id,
    created_by: ctx.userId,
    client_token: clientToken,
    months,
    period_start: period.startDateKey,
    period_end: period.endDateKey,
    timezone: ctx.timezone,
    currency: ctx.currency,
    figures,
  }).select("id").single();
  if (error) {
    // A concurrent request with the same key won the insert: return that one.
    if (error.code === "23505") {
      const winner = await findExisting(ctx.workspace.id, clientToken);
      if (winner) return { ok: true, id: winner, deduped: true };
    }
    console.error("lender summary: insert failed:", error.message);
    return fail("persist_failed");
  }
  return { ok: true, id: data.id as string, deduped: false };
}

/**
 * Creates a lender summary and charges for it. Used by the web action and the app's API, so no
 * path skips the charge. Same pattern as createStatementWithCredits (lib/credits/statements.ts),
 * with `required: true`: this service is sold only through credits, so while credits are off it
 * is refused ("This isn't available yet.") rather than given away. Everything that can be checked
 * without charging is checked first, because a key whose hold was given back cannot be reused.
 */
export async function createLenderSummaryWithCredits(input: { months: unknown; clientToken: unknown }): Promise<LenderSummaryOutcome> {
  if (!isLenderSummaryEnabled()) return fail("unavailable");
  const { months, clientToken } = input;
  if (!isLenderSummaryMonths(months) || typeof clientToken !== "string" || !UUID_RE.test(clientToken)) {
    return fail("invalid_input");
  }
  const ctxRes = await resolveContext();
  if (!ctxRes.ok) return ctxRes;
  const { ctx } = ctxRes;

  const result = await runWithCredits({
    workspaceId: ctx.workspace.id,
    service: "specialized_report",
    requestKey: clientToken,
    required: true,
    run: () => generate(ctx, months, clientToken),
    outcome: (r) => (!r.ok ? "failed" : r.deduped ? "duplicate" : "delivered"),
  });
  if ("kind" in result && result.kind === "credits") return { ok: false, kind: "credits", message: result.message };
  return result as LenderSummaryOutcome;
}

/** What a new lender summary would cost in the active Space. Null while credits (or the feature) are off. */
export async function getLenderSummaryQuote(): Promise<CreditQuote | null> {
  if (!isLenderSummaryEnabled()) return null;
  const workspaceId = await getActiveWorkspaceId();
  if (!workspaceId) return null;
  return getCreditQuote(workspaceId, "specialized_report");
}

export type LenderSummaryListItem = {
  id: string;
  months: number;
  periodStart: string;
  periodEnd: string;
  createdAt: string;
};

/** The active Space's lender summaries, newest first (RLS: members only). */
export async function listLenderSummaries(limit = 20): Promise<LenderSummaryListItem[]> {
  if (!isLenderSummaryEnabled()) return [];
  const workspaceId = await getActiveWorkspaceId();
  if (!workspaceId) return [];
  const { data, error } = await (await supabaseSession()).from("lender_summaries")
    .select("id, months, period_start, period_end, created_at")
    .eq("workspace_id", workspaceId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) {
    console.error("lender summaries: list failed:", error.message);
    return [];
  }
  return ((data ?? []) as { id: string; months: number; period_start: string; period_end: string; created_at: string }[])
    .map((r) => ({ id: r.id, months: r.months, periodStart: r.period_start, periodEnd: r.period_end, createdAt: r.created_at }));
}

export type LenderSummaryDocument =
  | { ok: true; pdf: Buffer; filename: string }
  | { ok: false; status: 404 | 500; error: "not found" | "lookup failed" | "failed to generate document" };

/**
 * One stored summary as a PDF, rendered from its stored `figures` (never recomputed). Ownership is
 * the caller's own session: RLS (lender_summaries_select_member) returns nothing for a Space the
 * caller does not belong to. Never charged: downloading what was already paid for stays free.
 */
export async function renderLenderSummaryDocument(id: string): Promise<LenderSummaryDocument> {
  if (!UUID_RE.test(id)) return { ok: false, status: 404, error: "not found" };
  const { data, error } = await (await supabaseSession()).from("lender_summaries")
    .select("id, figures, period_end").eq("id", id).maybeSingle();
  if (error) {
    console.error("lender summary document: lookup failed:", error.message);
    return { ok: false, status: 500, error: "lookup failed" };
  }
  if (!data) return { ok: false, status: 404, error: "not found" };
  const figures = parseLenderFigures(data.figures);
  if (!figures) return { ok: false, status: 500, error: "failed to generate document" };
  try {
    const pdf = await renderLenderSummaryPdf(figures);
    return { ok: true, pdf, filename: `OneLedger-Lender-Summary-${figures.periodStart}-to-${figures.periodEnd}.pdf` };
  } catch (e) {
    console.error("lender summary document: render failed:", (e as Error).message);
    return { ok: false, status: 500, error: "failed to generate document" };
  }
}

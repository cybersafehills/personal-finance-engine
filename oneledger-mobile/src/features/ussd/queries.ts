import { bearerPost } from "@/api/bearer";
import { supabase } from "@/api/supabase";
import { activeWorkspace } from "@/features/pay/payment-accounts";
import { getMessages } from "@/i18n/messages";

import { getOfflineRuntime } from "@/offline/runtime";
import { readDirectoryCache, touchDirectoryCache, writeDirectoryCache } from "./directory-cache";
import { filterDirectory, rankUsedServices } from "./directory";

import type { ParamKind } from "./capability";
import {
  type DirectoryCategory,
  type ServiceCodeDetail,
  type ServiceCodeListItem,
} from "./types";

// The USSD directory, read under RLS exactly as the web does
// (web/lib/ussd/queries.ts): a signed-in user only ever sees published codes in
// their effective window, so there is no manual state filtering here.

const LIST_COLUMNS =
  "id, slug, category, intent, display_name_en, ussd_template, accepts_parameters, state, verified_at, description_en, caution_text, effective_to, supported_networks, provider:service_providers!inner(display_name, slug, kind)";

type ProviderRow = { display_name: string; slug?: string; kind?: string };
type ListRow = {
  id: string;
  slug: string;
  category: DirectoryCategory;
  intent?: string | null;
  caution_text?: string | null;
  display_name_en: string;
  ussd_template: string;
  accepts_parameters: boolean;
  state: string;
  verified_at: string | null;
  description_en?: string | null;
  effective_to?: string | null;
  supported_networks?: string[] | null;
  provider: ProviderRow | ProviderRow[];
};

export function toListItem(row: ListRow): ServiceCodeListItem {
  const provider = Array.isArray(row.provider) ? row.provider[0] : row.provider;
  return {
    id: row.id,
    slug: row.slug,
    category: row.category,
    name: row.display_name_en,
    template: row.ussd_template,
    acceptsParameters: row.accepts_parameters,
    state: row.state,
    verified: row.verified_at != null,
    provider: provider?.display_name ?? "",
    providerSlug: provider?.slug ?? "",
    providerKind: provider?.kind,
    intent: row.intent,
    cautionText: row.caution_text,
    description: row.description_en,
    effectiveTo: row.effective_to,
  };
}

/** Characters PostgREST treats as syntax in an `or(...)` filter, removed from a search term. */
export function safeSearchTerm(term: string): string {
  return term.replace(/[%,()]/g, " ").trim();
}

/** The phone could not reach the server. Any answer from the server, a refusal included, is not this. */
function isOffline(message: string): boolean {
  return /^TypeError: (?:Failed to fetch|Network request failed|fetch failed)/i.test(message);
}
function check(error: { message: string } | null) {
  if (error) throw isOffline(error.message) ? new TypeError("Directory connection unavailable") : error;
}

/**
 * Changes whenever anything in the published directory does: a new or edited code
 * has a new date, a withdrawn or expired one lowers the count, and a renamed
 * provider has a new date. Two tiny reads, so checking often stays cheap however
 * long the directory gets.
 */
async function directoryStamp(): Promise<string> {
  const newest = (table: "service_codes" | "service_providers") =>
    supabase!.from(table).select("updated_at", { count: "exact" }).order("updated_at", { ascending: false }).limit(1);
  const answers = await Promise.all([newest("service_codes"), newest("service_providers")]);
  answers.forEach((a) => check(a.error));
  return answers.map((a) => `${a.count}@${(a.data?.[0] as { updated_at: string } | undefined)?.updated_at ?? ""}`).join("|");
}

const PAGE = 500;
/** Every published code with what it takes to dial it. Paged, because the server returns at most 1,000 rows. */
async function fetchDirectory(): Promise<ServiceCodeDetail[]> {
  const rows = new Map<string, DetailRow>();
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase!.from("service_codes").select(DETAIL_SELECT)
      .order("display_name_en", { ascending: true }).order("id", { ascending: true }).range(from, from + PAGE - 1);
    check(error);
    const page = (data ?? []) as unknown as DetailRow[];
    page.forEach((r) => rows.set(r.id, r));
    if (page.length < PAGE) break;
  }
  const slugs = new Map([...rows.values()].map((r) => [r.id, r.slug]));
  return [...rows.values()].map((r) => toDetail(r, (r.replacement_code_id && slugs.get(r.replacement_code_id)) || null));
}

export async function getDirectorySnapshot(): Promise<{ codes: ServiceCodeDetail[]; cachedAt: number | null }> {
  if (!supabase) throw new Error("not connected");
  const runtime = getOfflineRuntime();
  // A finished sync replaces the runtime object, so compare whose database it is.
  const sameAccount = () => { const now = getOfflineRuntime(); return now?.db === runtime?.db && now?.userId === runtime?.userId; };
  try {
    // Read before the codes: a change made in between is then picked up next time.
    const stamp = await directoryStamp();
    const saved = runtime ? await readDirectoryCache(runtime.db).catch(() => null) : null;
    if (runtime && !sameAccount()) throw new Error("account changed");
    if (runtime && saved && saved.stamp === stamp) {
      await touchDirectoryCache(runtime.db).catch(() => undefined);
      return { codes: saved.codes, cachedAt: null };
    }
    const codes = await fetchDirectory();
    if (runtime && !sameAccount()) throw new Error("account changed");
    if (runtime) await writeDirectoryCache(runtime.db, codes, stamp).catch(() => undefined);
    return { codes, cachedAt: null };
  } catch (error) {
    // Only transport failures allow an offline read, never auth or server rejection.
    if (!(error instanceof TypeError) || !runtime || !sameAccount()) throw error;
    const cached = await readDirectoryCache(runtime.db);
    if (!sameAccount()) throw error;
    if (!cached) return { codes: [], cachedAt: Date.now() };
    return { codes: cached.codes, cachedAt: cached.fetchedAt };
  }
}

/** Part of every sync, so new codes are on the phone before anyone opens the directory. */
export async function syncServiceDirectory(): Promise<void> {
  if (supabase && getOfflineRuntime()) await getDirectorySnapshot().catch(() => undefined);
}

export async function getServiceDirectory(filters: { query?: string; category?: string; providerSlug?: string } = {}): Promise<ServiceCodeListItem[]> {
  return filterDirectory((await getDirectorySnapshot()).codes, filters);
}

/** Existing per-user RLS history; no phone, amount, or filled template is stored. */
export async function getUsedServices(): Promise<{ recent: ServiceCodeListItem[]; frequent: ServiceCodeListItem[] }> {
  if (!supabase) throw new Error("not connected");
  const { data, error } = await supabase.from("service_recent_usage")
    .select(`action, occurred_at, service_code:service_codes!inner(${LIST_COLUMNS})`)
    .order("occurred_at", { ascending: false }).limit(50);
  if (error) throw new Error("Could not load recent services");
  const rows = (data ?? []) as unknown as { action: string; occurred_at: string; service_code: ListRow | null }[];
  return rankUsedServices(rows.flatMap(r => r.service_code ? [{ action: r.action, occurredAt: r.occurred_at, code: toListItem(r.service_code) }] : []));
}

export async function recordDialerUsage(serviceCodeId: string): Promise<void> {
  if (!supabase) return;
  const { workspaceId, userId } = await activeWorkspace();
  await supabase.from("service_recent_usage").insert({
    user_id: userId, workspace_id: workspaceId, service_code_id: serviceCodeId,
    action: "opened_dialer", capability_outcome: "dialer_opened",
  });
}

export async function getFavourites(): Promise<ServiceCodeListItem[]> {
  if (!supabase) throw new Error("not connected");
  const { data, error } = await supabase
    .from("service_favourites")
    .select(`created_at, service_code:service_codes!inner(${LIST_COLUMNS})`)
    .order("sort_position", { ascending: true, nullsFirst: false })
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) throw new Error(error.message);
  return (data ?? [])
    .map((r) => (r as unknown as { service_code: ListRow | null }).service_code)
    .filter((c): c is ListRow => c !== null)
    .map(toListItem);
}

export async function getFavouriteIds(): Promise<Set<string>> {
  if (!supabase) throw new Error("not connected");
  const { data, error } = await supabase.from("service_favourites").select("service_code_id");
  if (error) throw new Error(error.message);
  return new Set((data ?? []).map((r) => (r as { service_code_id: string }).service_code_id));
}

const DETAIL_SELECT = `${LIST_COLUMNS}, official_source_url, official_source_label, risk_text, replacement_code_id,
  parameters:service_code_parameters(key, label_en, kind, required, position, format_regex, format_hint_en, min_length, max_length),
  steps:service_code_steps(position, instruction_en)`;

type DetailRow = ListRow & {
  description_en: string | null;
  official_source_url: string | null;
  official_source_label: string | null;
  risk_text: string | null;
  replacement_code_id: string | null;
  parameters: {
    key: string;
    label_en: string;
    kind: ParamKind;
    required: boolean;
    position: number;
    format_regex: string | null;
    format_hint_en: string | null;
    min_length: number | null;
    max_length: number | null;
  }[];
  steps: { position: number; instruction_en: string }[];
};

function toDetail(row: DetailRow, replacementSlug: string | null): ServiceCodeDetail {
  return {
    ...toListItem(row),
    networks: row.supported_networks ?? [],
    description: row.description_en,
    sourceLabel: row.official_source_label,
    sourceUrl: row.official_source_url,
    riskText: row.risk_text,
    cautionText: row.caution_text ?? null,
    replacementSlug,
    parameters: (row.parameters ?? [])
      .map((p) => ({
        key: p.key,
        kind: p.kind,
        label: p.label_en,
        required: p.required,
        position: p.position,
        formatRegex: p.format_regex,
        formatHint: p.format_hint_en,
        minLength: p.min_length,
        maxLength: p.max_length,
      }))
      .sort((a, b) => a.position - b.position),
    steps: (row.steps ?? []).sort((a, b) => a.position - b.position).map((s) => s.instruction_en),
  };
}

/** `cachedAt` is set when the phone is offline and this is its saved copy. */
export async function getServiceCodeBySlug(slug: string): Promise<(ServiceCodeDetail & { cachedAt?: number | null }) | null> {
  if (!supabase) throw new Error("not connected");
  const runtime = getOfflineRuntime();
  const { data, error } = await supabase.from("service_codes").select(DETAIL_SELECT).eq("slug", slug).maybeSingle();
  if (error) {
    const saved = runtime && isOffline(error.message) ? await readDirectoryCache(runtime.db) : null;
    const code = saved?.codes.find((c) => c.slug === slug);
    if (!saved || !code || getOfflineRuntime()?.db !== runtime?.db) throw new Error(error.message);
    return { ...code, cachedAt: saved.fetchedAt };
  }
  if (!data) return null;
  const row = data as unknown as DetailRow;

  // No self-referential embed (PostgREST can't resolve it): a second query.
  let replacementSlug: string | null = null;
  if (row.replacement_code_id) {
    const { data: r } = await supabase.from("service_codes").select("slug").eq("id", row.replacement_code_id).maybeSingle();
    replacementSlug = (r as { slug: string } | null)?.slug ?? null;
  }
  return toDetail(row, replacementSlug);
}

/** Star or unstar a code. Returns the new state. Never executes a payment. */
export async function toggleFavourite(serviceCodeId: string, currentlyFavourite: boolean): Promise<boolean> {
  if (!supabase) throw new Error("not connected");
  if (currentlyFavourite) {
    const { error } = await supabase.from("service_favourites").delete().eq("service_code_id", serviceCodeId);
    if (error) throw new Error(error.message);
    return false;
  }
  const { workspaceId, userId } = await activeWorkspace();
  const { error } = await supabase
    .from("service_favourites")
    .insert({ user_id: userId, workspace_id: workspaceId, service_code_id: serviceCodeId });
  if (error) throw new Error(error.message);
  return true;
}

/** What can be wrong with a code; the words are in the catalog, the id is what is stored. */
export const REPORT_TYPES = ["incorrect_code", "outdated", "wrong_prerequisites", "provider_changed", "other"] as const;
export type ReportType = (typeof REPORT_TYPES)[number];

/** File a "this code is wrong" report; the database rate-limits it. Returns an error message, or null on success. */
export async function reportServiceCode(serviceCodeId: string, reportType: ReportType, details: string): Promise<string | null> {
  if (!supabase) return getMessages().common.notConnected;
  try {
    const { workspaceId, userId } = await activeWorkspace();
    const { error } = await supabase.from("service_code_reports").insert({
      service_code_id: serviceCodeId,
      reporter_user_id: userId,
      workspace_id: workspaceId,
      report_type: reportType,
      details: details.trim().slice(0, 2000) || null,
    });
    if (!error) return null;
    return /rate_limited/i.test(error.message)
      ? getMessages().connect.ussd.reportRateLimited
      : getMessages().connect.ussd.reportFailed;
  } catch {
    return getMessages().connect.ussd.reportFailed;
  }
}


export async function reorderFavourites(ids: string[]): Promise<void> {
  if (!supabase) throw new Error("Not connected");
  const { error } = await supabase.rpc("reorder_service_favourites", { p_ids: ids });
  if (error) throw new Error(getMessages().connect.ussd.reorderFailed);
}
export async function requestService(details: string): Promise<void> {
  const text = details.trim();
  if (text.length < 10 || text.length > 500 || /[\u0000-\u001f\u007f-\u009f]/.test(text)) throw new Error(getMessages().connect.ussd.describeService);
  const result = await bearerPost("/api/mobile/directory-suggestions", { body: text });
  if (result.kind !== "response" || result.status !== 200 ||
    typeof result.body !== "object" || result.body === null ||
    (result.body as { ok?: unknown }).ok !== true ||
    (result.body as { submitted?: unknown }).submitted !== true) throw new Error(getMessages().connect.ussd.requestUnavailable);
}

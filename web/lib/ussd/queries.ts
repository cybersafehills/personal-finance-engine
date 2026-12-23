import "server-only";
import { supabaseSession } from "../supabase-session-server";
import type { ParamSpec } from "./capability";
import { DIRECTORY_CATEGORIES, type DirectoryCategory } from "./categories";

// RLS-scoped reads for the USSD directory. Every query goes through the
// session client, so a non-admin only ever sees state='published' rows
// in their effective window (enforced by the Phase M RLS policies) - no
// manual state filtering here, deliberately (same rationale as
// lib/queries.ts's own header comment).

export {
  DIRECTORY_CATEGORIES,
  CATEGORY_LABELS,
  type DirectoryCategory,
} from "./categories";

export type ProviderRow = {
  id: string;
  slug: string;
  display_name: string;
  kind: string;
};

/** A provider and the categories it has services in. */
export type DirectoryProvider = ProviderRow & { categories: DirectoryCategory[] };

export type ServiceCodeListItem = {
  id: string;
  slug: string;
  category: DirectoryCategory;
  intent: string | null;
  display_name_en: string;
  display_name_rw: string | null;
  ussd_template: string;
  accepts_parameters: boolean;
  supported_networks: string[];
  state: string;
  verified_at: string | null;
  provider: ProviderRow;
};

export type ServiceCodeParameterRow = {
  key: string;
  label_en: string;
  label_rw: string | null;
  kind: ParamSpec["kind"];
  required: boolean;
  position: number;
  format_regex: string | null;
  format_hint_en: string | null;
  format_hint_rw: string | null;
  min_length: number | null;
  max_length: number | null;
};

export type ServiceCodeStepRow = {
  position: number;
  instruction_en: string;
  instruction_rw: string | null;
};

export type ServiceCodeDetail = ServiceCodeListItem & {
  description_en: string | null;
  description_rw: string | null;
  official_source_url: string | null;
  official_source_label: string | null;
  review_due_at: string | null;
  effective_to: string | null;
  risk_text: string | null;
  caution_text: string | null;
  replacement_code_id: string | null;
  replacement_slug: string | null;
  version: number;
  parameters: ServiceCodeParameterRow[];
  steps: ServiceCodeStepRow[];
};

const LIST_COLUMNS =
  "id, slug, category, intent, display_name_en, display_name_rw, ussd_template, accepts_parameters, supported_networks, state, verified_at, provider:service_providers!inner(id, slug, display_name, kind)";

export type DirectoryFilters = {
  query?: string;
  category?: string;
  providerSlug?: string;
};

/** The server returns at most 1,000 rows at once, so the directory is read in pages. */
const PAGE = 500;

export async function getServiceDirectory(
  filters: DirectoryFilters = {},
): Promise<ServiceCodeListItem[]> {
  const supabase = await supabaseSession();
  const term = filters.query?.trim().replace(/[%,()]/g, " ").trim();
  const page = (from: number) => {
    let q = supabase
      .from("service_codes")
      .select(LIST_COLUMNS)
      .order("display_name_en", { ascending: true })
      .order("id", { ascending: true })
      .range(from, from + PAGE - 1);
    if (term) {
      q = q.or(
        `display_name_en.ilike.%${term}%,description_en.ilike.%${term}%,ussd_template.ilike.%${term}%`,
      );
    }
    if (filters.category && (DIRECTORY_CATEGORIES as readonly string[]).includes(filters.category)) {
      q = q.eq("category", filters.category);
    }
    if (filters.providerSlug) q = q.eq("provider.slug", filters.providerSlug);
    return q;
  };

  const codes: ServiceCodeListItem[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from);
    if (error) {
      console.error("getServiceDirectory failed:", error.message);
      return [];
    }
    codes.push(...((data ?? []) as unknown as ServiceCodeListItem[]));
    if ((data ?? []).length < PAGE) return codes;
  }
}

// No `replacement:service_codes!...(slug)` embed - PostgREST cannot
// resolve a self-referential FK embed on this table ("Could not find a
// relationship between 'service_codes' and 'service_codes'"). The
// replacement slug is fetched with a second query in the shape helper.
const DETAIL_SELECT = `${LIST_COLUMNS}, description_en, description_rw, official_source_url, official_source_label, review_due_at, effective_to, risk_text, caution_text, replacement_code_id, version,
       parameters:service_code_parameters(key, label_en, label_rw, kind, required, position, format_regex, format_hint_en, format_hint_rw, min_length, max_length),
       steps:service_code_steps(position, instruction_en, instruction_rw)`;

async function resolveReplacementSlug(
  supabase: Awaited<ReturnType<typeof supabaseSession>>,
  replacementCodeId: unknown,
): Promise<string | null> {
  if (!replacementCodeId) return null;
  const { data } = await supabase
    .from("service_codes")
    .select("slug")
    .eq("id", replacementCodeId as string)
    .maybeSingle();
  return (data as { slug: string } | null)?.slug ?? null;
}

function sortChildren(row: Record<string, unknown>) {
  return {
    parameters: ((row.parameters as ServiceCodeParameterRow[]) ?? []).sort(
      (a, b) => a.position - b.position,
    ),
    steps: ((row.steps as ServiceCodeStepRow[]) ?? []).sort(
      (a, b) => a.position - b.position,
    ),
  };
}

export async function getServiceCodeById(id: string): Promise<ServiceCodeDetail | null> {
  const supabase = await supabaseSession();
  const { data, error } = await supabase
    .from("service_codes")
    .select(DETAIL_SELECT)
    .eq("id", id)
    .maybeSingle();
  if (error || !data) return null;
  const row = data as Record<string, unknown>;
  return {
    ...(row as unknown as ServiceCodeDetail),
    replacement_slug: await resolveReplacementSlug(supabase, row.replacement_code_id),
    ...sortChildren(row),
  };
}

export async function getServiceCodeBySlug(
  slug: string,
): Promise<ServiceCodeDetail | null> {
  const supabase = await supabaseSession();
  const { data, error } = await supabase
    .from("service_codes")
    .select(DETAIL_SELECT)
    .eq("slug", slug)
    .maybeSingle();

  if (error) {
    console.error("getServiceCodeBySlug failed:", error.message);
    return null;
  }
  if (!data) return null;

  const row = data as Record<string, unknown>;
  return {
    ...(row as unknown as ServiceCodeDetail),
    replacement_slug: await resolveReplacementSlug(supabase, row.replacement_code_id),
    ...sortChildren(row),
  };
}

export type FavouriteListItem = ServiceCodeListItem & { favourited_at: string };

export async function getFavourites(): Promise<FavouriteListItem[]> {
  const supabase = await supabaseSession();
  const { data, error } = await supabase
    .from("service_favourites")
    .select(
      `created_at, service_code:service_codes!inner(${LIST_COLUMNS})`,
    )
    .order("sort_position", { ascending: true, nullsFirst: false })
    .order("created_at", { ascending: false })
    .limit(50);

  if (error) {
    console.error("getFavourites failed:", error.message);
    return [];
  }
  return (data ?? [])
    .map((r) => {
      const row = r as Record<string, unknown>;
      const code = row.service_code as ServiceCodeListItem | null;
      if (!code) return null;
      return { ...code, favourited_at: row.created_at as string };
    })
    .filter((x): x is FavouriteListItem => x !== null);
}

export async function getFavouriteCodeIds(): Promise<Set<string>> {
  const supabase = await supabaseSession();
  const { data, error } = await supabase
    .from("service_favourites")
    .select("service_code_id");
  if (error) return new Set();
  return new Set((data ?? []).map((r) => (r as { service_code_id: string }).service_code_id));
}

export type RecentListItem = ServiceCodeListItem & {
  last_action: string;
  last_used_at: string;
};

export async function getRecentServices(limit = 6): Promise<RecentListItem[]> {
  const supabase = await supabaseSession();
  const { data, error } = await supabase
    .from("service_recent_usage")
    .select(`action, occurred_at, service_code:service_codes!inner(${LIST_COLUMNS})`)
    .order("occurred_at", { ascending: false })
    .limit(60);

  if (error) {
    console.error("getRecentServices failed:", error.message);
    return [];
  }

  const seen = new Set<string>();
  const out: RecentListItem[] = [];
  for (const r of data ?? []) {
    const row = r as Record<string, unknown>;
    const code = row.service_code as ServiceCodeListItem | null;
    if (!code || seen.has(code.id)) continue;
    seen.add(code.id);
    out.push({
      ...code,
      last_action: row.action as string,
      last_used_at: row.occurred_at as string,
    });
    if (out.length >= limit) break;
  }
  return out;
}

/**
 * The published send-money-style code for a provider, if the directory
 * has one - used to give an Assisted Quick Pay draft a real USSD
 * template to hand off with. Matched by provider slug + intent.
 */
export async function getServiceCodeForPayment(
  providerNetwork: "mtn" | "airtel" | null,
  intent: string,
): Promise<ServiceCodeDetail | null> {
  if (!providerNetwork) return null;
  const supabase = await supabaseSession();
  const { data, error } = await supabase
    .from("service_codes")
    .select(
      `${LIST_COLUMNS}, description_en, description_rw, official_source_url, official_source_label, review_due_at, effective_to, risk_text, caution_text, replacement_code_id, version,
       parameters:service_code_parameters(key, label_en, label_rw, kind, required, position, format_regex, format_hint_en, format_hint_rw, min_length, max_length),
       steps:service_code_steps(position, instruction_en, instruction_rw)`,
    )
    .eq("intent", intent)
    // Staff can see drafts too. The console allows one live payment code per
    // network; oldest first keeps the answer steady if there are ever more.
    .eq("state", "published")
    .contains("supported_networks", [providerNetwork])
    .order("created_at", { ascending: true })
    .order("id", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (error || !data) return null;
  const row = data as Record<string, unknown>;
  return {
    ...(row as unknown as ServiceCodeDetail),
    replacement_slug: null,
    parameters: ((row.parameters as ServiceCodeDetail["parameters"]) ?? []).sort(
      (a, b) => a.position - b.position,
    ),
    steps: ((row.steps as ServiceCodeDetail["steps"]) ?? []).sort(
      (a, b) => a.position - b.position,
    ),
  };
}

/** Providers with at least one service to show: picking one is never a dead end. */
export async function getActiveProviders(): Promise<DirectoryProvider[]> {
  const supabase = await supabaseSession();
  const { data, error } = await supabase
    .from("service_providers")
    .select("id, slug, display_name, kind, service_codes!inner(category)")
    .order("display_name", { ascending: true });
  if (error) {
    console.error("getActiveProviders failed:", error.message);
    return [];
  }
  return ((data ?? []) as unknown as (ProviderRow & { service_codes: { category: DirectoryCategory }[] })[])
    .map(({ service_codes, ...provider }) => ({
      ...provider,
      categories: [...new Set(service_codes.map((c) => c.category))],
    }));
}

/** Frequently used within the existing privacy-limited 50-event history. */
export async function getFrequentServices(limit = 6): Promise<ServiceCodeListItem[]> {
  const supabase = await supabaseSession();
  const { data, error } = await supabase.from("service_recent_usage")
    .select(`action, occurred_at, service_code:service_codes!inner(${LIST_COLUMNS})`)
    .in("action", ["opened_dialer", "copied_code", "used_template"])
    .order("occurred_at", { ascending: false }).limit(50);
  if (error) return [];
  const counts = new Map<string, { code: ServiceCodeListItem; count: number; latest: number }>();
  for (const row of data ?? []) {
    const r = row as unknown as { occurred_at: string; service_code: ServiceCodeListItem | null };
    const code = r.service_code;
    const at = Date.parse(r.occurred_at);
    if (!code || !Number.isFinite(at)) continue;
    const previous = counts.get(code.id);
    counts.set(code.id, { code, count: (previous?.count ?? 0) + 1, latest: Math.max(at, previous?.latest ?? -Infinity) });
  }
  return [...counts.values()].filter(c => c.count >= 2)
    .sort((a, b) => b.count - a.count || b.latest - a.latest || a.code.id.localeCompare(b.code.id))
    .slice(0, limit).map(c => c.code);
}

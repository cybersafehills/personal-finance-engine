import type { ServiceCodeListItem } from "./types";

export function filterDirectory(codes: ServiceCodeListItem[], filters: {
  query?: string; category?: string; providerSlug?: string;
}): ServiceCodeListItem[] {
  const term = (filters.query ?? "").trim().toLocaleLowerCase();
  return codes.filter(code => (!filters.category || code.category === filters.category) &&
    (!filters.providerSlug || code.providerSlug === filters.providerSlug) &&
    (!term || [code.name, code.template, code.provider, code.description ?? ""].some(s => s.toLocaleLowerCase().includes(term))));
}

/** Frequency is a count of handoffs/copies in the retained 50 actions, never payments. */
export function rankUsedServices(rows: { action: string; occurredAt: string; code: ServiceCodeListItem }[]): {
  recent: ServiceCodeListItem[]; frequent: ServiceCodeListItem[];
} {
  const counts = new Map<string, { code: ServiceCodeListItem; count: number; latest: number }>();
  for (const row of rows) {
    if (!["opened_dialer", "copied_code", "used_template"].includes(row.action)) continue;
    const at = Date.parse(row.occurredAt);
    if (!Number.isFinite(at)) continue;
    const existing = counts.get(row.code.id);
    counts.set(row.code.id, { code: row.code, count: (existing?.count ?? 0) + 1, latest: Math.max(at, existing?.latest ?? -Infinity) });
  }
  const entries = [...counts.values()];
  return {
    recent: entries.sort((a, b) => b.latest - a.latest || a.code.id.localeCompare(b.code.id)).slice(0, 6).map(r => r.code),
    frequent: entries.filter(r => r.count >= 2).sort((a, b) => b.count - a.count || b.latest - a.latest || a.code.id.localeCompare(b.code.id)).slice(0, 6).map(r => r.code),
  };
}

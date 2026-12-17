// Pure filtering for the audit log and activity lists. The database pages these
// lists by time only, so a filter here narrows the window that was loaded; the
// pages say so ("N of M loaded") instead of implying a full-history search.

export const FILTER_WINDOW = 200;

export type AuditFilter = { q: string; outcome: string; role: string; corr: string };
type AuditLike = { actor_role: string | null; actor_ref: string | null; action: string; target_type: string | null; target_id: string | null; outcome: string; reason: string | null; correlation_id: string };

const clean = (v: string | undefined, max = 80) => (v ?? "").trim().slice(0, max);

export function parseAuditFilter(sp: { q?: string; outcome?: string; role?: string; corr?: string }): AuditFilter {
  return {
    q: clean(sp.q),
    outcome: ["success", "denied", "failed"].includes(sp.outcome ?? "") ? sp.outcome! : "",
    role: clean(sp.role, 40),
    corr: /^[0-9a-f-]{4,36}$/i.test(sp.corr ?? "") ? sp.corr!.toLowerCase() : "",
  };
}

export const isFiltered = (f: AuditFilter) => Boolean(f.q || f.outcome || f.role || f.corr);

export function filterAudit<T extends AuditLike>(rows: T[], f: AuditFilter): T[] {
  const q = f.q.toLowerCase();
  return rows.filter((r) => {
    if (f.outcome && r.outcome !== f.outcome) return false;
    if (f.role && r.actor_role !== f.role) return false;
    if (f.corr && !r.correlation_id.toLowerCase().startsWith(f.corr)) return false;
    if (q) {
      const hay = [r.action, r.target_type, r.target_id, r.reason, r.actor_ref].filter(Boolean).join(" ").toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

type ActivityLike = { event: string; subject: string; category: string; status: string };
export function filterActivity<T extends ActivityLike>(rows: T[], q: string): T[] {
  const needle = q.trim().toLowerCase();
  if (!needle) return rows;
  return rows.filter((r) => [r.event, r.subject, r.category, r.status].join(" ").toLowerCase().includes(needle));
}

/** Where an activity row leads: registrations go to Registrations, admin actions to the audit trail for that action. */
export function activityHref(r: { event_type: "registration" | "admin_action"; event: string }, canAudit: boolean): string | null {
  if (r.event_type === "registration") return "/customers/registrations";
  return canAudit ? `/security/audit-logs?${new URLSearchParams({ q: r.event })}` : null;
}

/** Keeps the active filters when building a link. Empty values are dropped. */
export function withParams(base: string, params: Record<string, string | undefined>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) sp.set(k, v);
  const s = sp.toString();
  return s ? `${base}?${s}` : base;
}

// Pure helpers for the support and customer-detail pages (tested).

export type TicketRow = {
  id: string; ref: string; subject: string; category: string; priority: string; status: string;
  updated_at: string; customer_ref: string | null; assignee_email: string | null;
  source?: string; awaiting_staff?: boolean;
};
export type TicketFilter = { q: string; priority: string; category: string; who: string; chan: string };

export const ACTIVE = ["open", "in_progress", "waiting", "escalated"];
const clean = (v: string | undefined, max = 80) => (v ?? "").trim().slice(0, max);

export function parseTicketFilter(sp: { q?: string; priority?: string; category?: string; who?: string; chan?: string }): TicketFilter {
  return {
    q: clean(sp.q),
    priority: ["low", "normal", "high", "urgent"].includes(sp.priority ?? "") ? sp.priority! : "",
    category: /^[a-z_]{3,40}$/.test(sp.category ?? "") ? sp.category! : "",
    who: ["me", "unassigned"].includes(sp.who ?? "") ? sp.who! : "",
    chan: ["whatsapp", "needs_reply"].includes(sp.chan ?? "") ? sp.chan! : "",
  };
}
export const ticketFiltered = (f: TicketFilter) => Boolean(f.q || f.priority || f.category || f.who || f.chan);

export function filterTickets(rows: TicketRow[], f: TicketFilter, myEmail: string | null): TicketRow[] {
  const q = f.q.toLowerCase();
  return rows.filter((r) => {
    if (f.priority && r.priority !== f.priority) return false;
    if (f.category && r.category !== f.category) return false;
    if (f.chan === "whatsapp" && r.source !== "whatsapp") return false;
    if (f.chan === "needs_reply" && !r.awaiting_staff) return false;
    if (f.who === "unassigned" && r.assignee_email) return false;
    if (f.who === "me" && (!myEmail || r.assignee_email !== myEmail)) return false;
    if (q && !`${r.ref} ${r.subject} ${r.customer_ref ?? ""}`.toLowerCase().includes(q)) return false;
    return true;
  });
}

/** Whole days since last activity on an ACTIVE ticket; null when not active or under a day. */
export function quietDays(t: { status: string; updated_at: string }, now: Date = new Date()): number | null {
  if (!ACTIVE.includes(t.status)) return null;
  const ms = now.getTime() - new Date(t.updated_at).getTime();
  if (!Number.isFinite(ms)) return null;
  const d = Math.floor(ms / 86_400_000);
  return d >= 1 ? d : null;
}

export type Signal = { key: string; label: string; tone: "attention" | "info" };
type CustomerLike = {
  status: string; email_confirmed: boolean; onboarding_step: string; last_sign_in_at: string | null;
  workspaces: { accounts: number; connections: number; last_activity: string | null }[];
};

/** Plain observations about one customer. Facts from the record, never a score or a guess about intent. */
export function customerSignals(c: CustomerLike, now: Date = new Date()): Signal[] {
  const out: Signal[] = [];
  if (c.status === "suspended") out.push({ key: "suspended", label: "Account is suspended", tone: "attention" });
  if (!c.email_confirmed) out.push({ key: "email", label: "Email not verified", tone: "attention" });
  if (c.onboarding_step !== "completed") out.push({ key: "onboarding", label: `Onboarding not finished (${c.onboarding_step})`, tone: "info" });
  if (c.workspaces.length === 0) out.push({ key: "no_ws", label: "No active workspace", tone: "attention" });
  else {
    if (c.workspaces.every((w) => w.accounts === 0)) out.push({ key: "no_accounts", label: "No money account added", tone: "info" });
    else if (c.workspaces.every((w) => w.connections === 0)) out.push({ key: "no_conn", label: "No automatic tracking connected", tone: "info" });
  }
  const times = [c.last_sign_in_at, ...c.workspaces.map((w) => w.last_activity)].filter(Boolean).map((t) => new Date(t as string).getTime());
  if (times.length > 0) {
    const days = Math.floor((now.getTime() - Math.max(...times)) / 86_400_000);
    if (days >= 30) out.push({ key: "quiet", label: `No activity for ${days} days`, tone: "info" });
  }
  return out;
}

/** Whole hours until an ISO time, never negative; 0 for a missing or past time. */
export function hoursUntil(iso: string | null, now: Date = new Date()): number {
  if (!iso) return 0;
  const ms = new Date(iso).getTime() - now.getTime();
  return Number.isFinite(ms) ? Math.max(0, Math.round(ms / 3_600_000)) : 0;
}

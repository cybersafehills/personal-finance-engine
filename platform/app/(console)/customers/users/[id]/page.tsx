import Link from "next/link";
import { notFound } from "next/navigation";
import { buttonCls, ghostButtonCls, inputCls, Card, ErrorState, KpiCard, PageHeader, StatusPill, DataTable, EmptyState } from "../../../../../components/ui/primitives";
import { Flash } from "../../../../../components/ui/Flash";
import { Icon } from "../../../../../components/ui/Icon";
import { auditView, consoleRpc, requireSession } from "../../../../../lib/console/access";
import type { AccessGrants } from "../../../../../lib/console/access-grants";
import { customerStatus } from "../../../../../lib/console/customer-accounts";
import { can } from "../../../../../lib/console/permissions";
import { customerSignals, type TicketRow } from "../../../../../lib/console/support";
import { formatDate, formatDateTime, PLAN_LABELS, timeAgo } from "../../../../../lib/format";

import { AccessGrantsCard } from "./AccessGrantsCard";
import { AccountCard, type CustomerAccount } from "./AccountCard";
import { grantMfaReset } from "./actions";
import { MfaResetTable, VERIFICATION_METHODS, type MfaResetList } from "./MfaResetList";

export const metadata = { title: "Customer" };

type Detail = {
  customer_ref: string; display_name: string | null; status: "active" | "suspended"; created_at: string;
  locale: string; timezone: string; onboarding_step: string; email_confirmed: boolean; mfa_enrolled: boolean; last_sign_in_at: string | null;
  workspaces: { ref: string; name: string; kind: string; member_role: string; status: string; plan: string | null; accounts: number; connections: number; last_activity: string | null }[];
};

export default async function CustomerPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const session = await requireSession();
  const res = await consoleRpc<Detail>(session, "console_customer_detail", { p_id: id });
  if (!res.ok) return (<><PageHeader title="Customer" /><ErrorState message="This customer could not be loaded." /></>);
  await auditView(session, "customer.viewed", id.slice(0, 8));
  const c = res.data;
  const signals = customerSignals(c);
  const canSupport = can(session.access, "manage_support_tickets");
  const tickets = canSupport ? await consoleRpc<{ rows: TicketRow[] }>(session, "console_support_list", { p_status: null, p_limit: 100 }) : null;
  const mine = tickets?.ok ? tickets.data.rows.filter((t) => t.customer_ref === id.slice(0, 8)) : [];
  const canRevoke = can(session.access, "revoke_mfa_reset");
  const resets = can(session.access, "reset_customer_mfa") || canRevoke
    ? await consoleRpc<MfaResetList>(session, "console_mfa_reset_list", { p_customer_id: id })
    : null;
  const openReset = resets?.ok && resets.data.rows.some((r) => r.status === "approved" || r.status === "pending_approval");
  const canReset = can(session.access, "reset_customer_mfa");
  const access = can(session.access, "grant_platform_access")
    ? await consoleRpc<AccessGrants>(session, "console_access_grants", { p_customer_id: id })
    : null;
  const account = can(session.access, "manage_customer_accounts") && can(session.access, "view_customer_email")
    ? await consoleRpc<CustomerAccount>(session, "console_customer_account", { p_id: id })
    : null;
  const status = customerStatus(account?.ok ? account.data.status : c.status);
  const totalAccounts = c.workspaces.reduce((a, w) => a + w.accounts, 0);
  const totalConnections = c.workspaces.reduce((a, w) => a + w.connections, 0);
  const lastActivity = [c.last_sign_in_at, ...c.workspaces.map((w) => w.last_activity)].filter(Boolean).sort().pop() ?? null;
  const STATUS_TONE: Record<string, "info" | "danger" | "positive" | "neutral"> = { open: "info", in_progress: "info", waiting: "neutral", escalated: "danger", resolved: "positive", closed: "neutral" };
  const fact = (k: string, v: React.ReactNode) => (
    <div className="flex items-center justify-between gap-4 border-b border-border py-2.5 text-sm last:border-0"><dt className="text-text-3">{k}</dt><dd className="text-right">{v}</dd></div>
  );
  return (
    <>
      <Link href="/customers/users" className="mb-3 inline-flex items-center gap-1 text-sm text-text-3 hover:text-text"><Icon name="prev" size={14} /> All users</Link>
      <PageHeader title={c.display_name ?? "Unnamed customer"} subtitle={account?.ok ? `Customer ${c.customer_ref} · ${account.data.email ?? "no email"}` : `Customer ${c.customer_ref} · metadata only; no email, contact or financial data is shown.`}
        actions={<StatusPill tone={status.tone}>{status.label}</StatusPill>} />
      <Flash ok={sp.ok} err={sp.err} />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard label="Workspaces" value={c.workspaces.length} hint={c.workspaces.map((w) => PLAN_LABELS[w.plan ?? ""] ?? "No plan").join(", ") || "None"} />
        <KpiCard label="Money accounts" value={totalAccounts} hint="Across active workspaces" />
        <KpiCard label="Connections" value={totalConnections} hint="Automatic tracking sources" />
        <KpiCard label="Last activity" value={<span className="text-xl">{lastActivity ? timeAgo(lastActivity) : "None"}</span>} hint="Sign-in or recorded transaction" />
      </div>
      {signals.length > 0 ? (
        <Card title="Worth knowing" subtitle="Facts from the record, not a judgement about the customer" className="mb-4">
          <ul className="flex flex-wrap gap-2">{signals.map((g) => <li key={g.key}><StatusPill tone={g.tone}>{g.label}</StatusPill></li>)}</ul>
        </Card>
      ) : null}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[22rem_minmax(0,1fr)]">
        <Card title="Account"><dl>
          {fact("Registered", formatDate(c.created_at))}
          {fact("Email verified", <StatusPill tone={c.email_confirmed ? "positive" : "attention"}>{c.email_confirmed ? "Yes" : "Not yet"}</StatusPill>)}
          {fact("Onboarding", c.onboarding_step === "completed" ? "Completed" : `In progress (${c.onboarding_step})`)}
          {fact("Two-step sign-in", <StatusPill tone={c.mfa_enrolled ? "positive" : "neutral"}>{c.mfa_enrolled ? "Enrolled" : "Not enrolled"}</StatusPill>)}
          {fact("Last sign-in", c.last_sign_in_at ? `${formatDateTime(c.last_sign_in_at)} (${timeAgo(c.last_sign_in_at)})` : "Never")}
          {fact("Locale / timezone", `${c.locale} · ${c.timezone}`)}
        </dl></Card>
        <Card title="Workspaces" subtitle="Where this customer is an active member" padded={false}>
          {c.workspaces.length === 0 ? <EmptyState message="No active workspace memberships." /> : (
            <div className="p-1"><DataTable caption="Customer workspaces" columns={["Workspace", "Type", "Their role", "Plan", "Accounts", "Connections", "Last activity"]}>
              {c.workspaces.map((w) => (
                <tr key={w.ref}>
                  <td className="px-3 py-2.5"><span className="font-medium">{w.name}</span><span className="ml-2 font-mono text-xs text-text-3">{w.ref}</span></td>
                  <td className="px-3 py-2.5 capitalize text-text-2">{w.kind}</td>
                  <td className="px-3 py-2.5 capitalize text-text-2">{w.member_role}</td>
                  <td className="px-3 py-2.5 text-text-2">{w.plan ? (PLAN_LABELS[w.plan] ?? w.plan) : "—"}</td>
                  <td className="px-3 py-2.5 text-text-2">{w.accounts}</td>
                  <td className="px-3 py-2.5 text-text-2">{w.connections}</td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-text-2">{w.last_activity ? timeAgo(w.last_activity) : "None"}</td>
                </tr>
              ))}
            </DataTable></div>
          )}
        </Card>
      </div>
      {account ? (account.ok
        ? <AccountCard account={account.data} id={id} name={c.display_name ?? c.customer_ref} />
        : <Card title="Account access" className="mt-4"><ErrorState message="Account access could not be loaded." /></Card>) : null}
      {access ? <AccessGrantsCard data={access.ok ? access.data : null} customer={id} /> : null}
      {resets ? (
        <Card title="Two-step reset" subtitle="For a customer with no authenticator and no recovery codes. Confirm who they are first. Never ask for a password, an authenticator code or secret, or a recovery code." className="mt-4">
          {!resets.ok ? <ErrorState message="Resets could not be loaded." /> : resets.data.rows.length > 0
            ? <MfaResetTable list={resets.data} customer={id} canApprove={can(session.access, "approve_escalated_mfa_reset")} canRevoke={canRevoke} /> : null}
          {canReset && c.mfa_enrolled && !openReset ? (
            mine.length === 0 ? <p className="text-sm text-text-3">Log a support ticket for this customer to reset their two-step sign-in.</p> : (
              <form action={grantMfaReset} className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-6">
                <input type="hidden" name="customer" value={id} />
                <label className="text-sm md:col-span-2"><span className="mb-1 block text-text-2">Ticket</span>
                  <select name="ticket" className={`${inputCls} w-full`}>{mine.map((t) => <option key={t.id} value={t.id}>{t.ref} · {t.subject}</option>)}</select></label>
                <label className="text-sm md:col-span-4"><span className="mb-1 block text-text-2">What happened and what you checked (at least 10 characters; recorded)</span>
                  <input name="reason" required minLength={10} maxLength={500} className={`${inputCls} w-full`} /></label>
                <fieldset className="text-sm md:col-span-6">
                  <legend className="mb-1 text-text-2">Identity checks done (at least two, including a call back, video or in person)</legend>
                  {Object.entries(VERIFICATION_METHODS).map(([value, label]) => (
                    <label key={value} className="mr-4 inline-flex items-center gap-2"><input type="checkbox" name="method" value={value} />{label}</label>
                  ))}
                </fieldset>
                <label className="inline-flex items-center gap-2 text-sm md:col-span-6"><input type="checkbox" name="suspicious" />Something seems wrong: send this to a second approver</label>
                <div className="md:col-span-6"><button className={buttonCls}>Approve reset</button></div>
              </form>
            )
          ) : null}
        </Card>
      ) : null}
      {canSupport ? (
        <Card title="Support history" subtitle="Tickets logged for this customer (most recent 100 tickets searched)" className="mt-4" padded={false}
          action={<Link href={`/customers/support?customer=${id}`} className={ghostButtonCls}>Log a ticket</Link>}>
          {!tickets?.ok ? <div className="p-4"><ErrorState message="Tickets could not be loaded." /></div> : mine.length === 0 ? <EmptyState message="No tickets for this customer." /> : (
            <div className="p-1"><DataTable caption="Tickets for this customer" columns={["Ticket", "Subject", "Status", "Updated"]}>
              {mine.map((t) => (
                <tr key={t.id}>
                  <td className="px-3 py-2.5 font-mono text-xs text-text-2">{t.ref}</td>
                  <td className="px-3 py-2.5"><Link href={`/customers/support/${t.id}`} className="font-medium text-accent hover:underline">{t.subject}</Link></td>
                  <td className="px-3 py-2.5"><StatusPill tone={STATUS_TONE[t.status] ?? "neutral"}>{t.status.replace("_", " ")}</StatusPill></td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-text-2">{timeAgo(t.updated_at)}</td>
                </tr>
              ))}
            </DataTable></div>
          )}
        </Card>
      ) : null}
    </>
  );
}

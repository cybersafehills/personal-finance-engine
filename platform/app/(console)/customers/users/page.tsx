import Link from "next/link";
import {
  Card,
  EmptyState,
  ErrorState,
  PageHeader,
  Segmented,
} from "../../../../components/ui/primitives";
import { auditView, consoleRpc, requireSession } from "../../../../lib/console/access";
import { can } from "../../../../lib/console/permissions";
import { Flash } from "../../../../components/ui/Flash";
import { SubmitButton } from "../../../../components/ui/SubmitButton";
import { UserTable, type UserRow } from "./UserTable";

export const metadata = { title: "Users" };

const PAGE = 25;
const STATUSES = [
  { key: "all", label: "All" },
  { key: "active", label: "Active" },
  { key: "paused", label: "Paused" },
  { key: "suspended", label: "Suspended" },
  { key: "deleting", label: "Being deleted" },
];

export default async function UsersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; bc?: string; bid?: string; ok?: string; err?: string }>;
}) {
  const session = await requireSession();
  if (!can(session.access, "view_customer_metadata")) {
    return (
      <>
        <PageHeader title="Users" />
        <ErrorState message="Your role does not include customer metadata." />
      </>
    );
  }
  const sp = await searchParams;
  const q = (sp.q ?? "").slice(0, 254);
  const showEmail = can(session.access, "view_customer_email");
  const canAct = showEmail && can(session.access, "manage_customer_accounts");
  const status = STATUSES.find((s) => s.key === sp.status)?.key ?? "all";
  const bc = sp.bc && !Number.isNaN(Date.parse(sp.bc)) ? new Date(sp.bc).toISOString() : null;
  const bid = sp.bid && /^[0-9a-f-]{36}$/i.test(sp.bid) ? sp.bid : null;

  // Searching or opening the first page is an audited read of customer metadata.
  if (!bc) await auditView(session, "customer_directory.viewed", q ? "search" : "list");

  const res = await consoleRpc<UserRow[]>(session, "console_customer_directory", {
    p_search: q || null,
    p_status: status === "all" ? null : status,
    p_limit: PAGE,
    p_before_created: bc,
    p_before_id: bid,
  });

  const base = (st: string) =>
    `/customers/users?${new URLSearchParams({ ...(q ? { q } : {}), ...(st !== "all" ? { status: st } : {}) })}`;

  return (
    <>
      <PageHeader
        title="Users"
        subtitle={showEmail ? "Account details and emails. No financial data is shown." : "Account metadata only. No email, contact details or financial data is shown."}
        actions={
          <Segmented
            label="Account status"
            active={status}
            items={STATUSES.map((s) => ({ ...s, href: base(s.key) }))}
          />
        }
      />
      <Flash ok={sp.ok} err={sp.err} />
      <Card>
        <form action="/customers/users" className="mb-3 flex gap-2">
          {status !== "all" ? <input type="hidden" name="status" value={status} /> : null}
          <input
            name="q"
            defaultValue={q}
            placeholder={showEmail ? "Search by name, email or customer reference" : "Search by name or customer reference"}
            aria-label="Search customers"
            className="w-full max-w-sm rounded-control border border-border-strong bg-surface px-3 py-1.5 text-sm"
          />
          <SubmitButton native className="rounded-control bg-accent px-3 py-1.5 text-sm font-medium text-accent-fg">Search</SubmitButton>
          {q ? <Link href={base(status)} className="self-center text-sm text-accent underline">Clear</Link> : null}
        </form>
        {!res.ok ? (
          <ErrorState message="The directory could not be loaded." />
        ) : res.data.length === 0 ? (
          <EmptyState message="No customers match." />
        ) : (
          <>
            <UserTable rows={res.data} showEmail={showEmail} canAct={canAct} />
            {res.data.length === PAGE ? (
              <div className="mt-3 text-right">
                <Link
                  href={`${base(status)}${base(status).includes("?") && base(status).length > "/customers/users?".length ? "&" : ""}bc=${encodeURIComponent(res.data[res.data.length - 1].created_at)}&bid=${res.data[res.data.length - 1].id}`}
                  className="text-sm text-accent underline"
                >
                  Older customers →
                </Link>
              </div>
            ) : null}
          </>
        )}
      </Card>
    </>
  );
}

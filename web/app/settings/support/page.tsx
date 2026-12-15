import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { PageHeader } from "../../../components/PageHeader";
import { Badge } from "../../../components/Badge";
import { formatZonedDateTime } from "../../../lib/format";
import { supabaseSession } from "../../../lib/supabase-session-server";
import { categoryLabel, statusLabel, supportEnabled } from "../../../lib/support/model";
import { SupportError, listSupportRequests } from "../../../lib/support/server";

export const dynamic = "force-dynamic";
export const metadata = { title: "Help & support" };

type Row = {
  id: string; ref: string; subject: string; category: string; status: string; updated_at: string;
  has_unread_reply: boolean; needs_your_reply: boolean;
  latest: { author: string; preview: string } | null;
};

export default async function SupportPage() {
  if (!supportEnabled(process.env.SUPPORT_ENABLED)) notFound();
  const supabase = await supabaseSession();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=%2Fsettings%2Fsupport");
  const { data: profile } = await supabase.from("profiles").select("timezone").eq("id", user.id).maybeSingle();
  const timeZone = (profile?.timezone as string | undefined) ?? "Africa/Kigali";

  let rows: Row[] = [];
  let failed = false;
  try {
    rows = (await listSupportRequests()).rows as unknown as Row[];
  } catch (e) {
    if (e instanceof SupportError && e.failure.message === "Support is not available right now.") notFound();
    failed = true;
  }

  return (
    <div>
      <PageHeader
        backHref="/settings"
        title="Help & support"
        subtitle="Ask OneLedger Support about anything to do with your account or the app. Only you and authorised OneLedger Support staff can see your requests."
        action={
          <Link href="/settings/support/new" className="inline-flex min-h-11 items-center rounded-button bg-accent px-4 text-sm font-medium text-on-accent">
            New request
          </Link>
        }
      />
      {failed ? (
        <p role="alert" className="rounded-card border border-border-subtle p-4 text-sm">
          Your requests could not be loaded. Please try again in a moment.
        </p>
      ) : rows.length === 0 ? (
        <p className="rounded-card border border-border-subtle p-4 text-sm text-text-secondary">
          You have no support requests yet.
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {rows.map((r) => (
            <li key={r.id}>
              <Link
                href={`/settings/support/${r.id}`}
                className="flex flex-col gap-1 rounded-card border border-border-subtle bg-surface p-4 hover:bg-background focus-visible:bg-background"
              >
                <span className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium text-text-primary">{r.subject}</span>
                  <Badge variant={r.status === "waiting_for_you" ? "attention" : r.status === "resolved" ? "positive" : "neutral"}>
                    {statusLabel(r.status)}
                  </Badge>
                  {r.has_unread_reply ? <Badge variant="accent">New reply</Badge> : null}
                </span>
                <span className="text-xs text-text-muted">
                  {r.ref} · {categoryLabel(r.category)} · Updated {formatZonedDateTime(r.updated_at, timeZone)}
                </span>
                {r.latest ? (
                  <span className="line-clamp-2 text-sm text-text-secondary">
                    {r.latest.author === "staff" ? "Support: " : "You: "}
                    {r.latest.preview}
                  </span>
                ) : null}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

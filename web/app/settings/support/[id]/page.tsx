import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { randomUUID } from "node:crypto";

import { PageHeader } from "../../../../components/PageHeader";
import { Badge } from "../../../../components/Badge";
import { ThreadForm } from "../../../../components/support/SupportForms";
import { formatZonedDateTime } from "../../../../lib/format";
import { supabaseSession } from "../../../../lib/supabase-session-server";
import { categoryLabel, isUuid, statusLabel, supportEnabled } from "../../../../lib/support/model";
import { SupportError, getSupportRequest, markSupportSeen } from "../../../../lib/support/server";
import { reopenAction, replyAction } from "../actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Support request" };

type Message = { id: string; author: "customer" | "staff"; kind: "message" | "resolution"; body: string; created_at: string };
type Detail = {
  id: string; ref: string; subject: string; category: string; status: string; created_at: string;
  resolution_summary: string | null; can_reply: boolean; can_reopen: boolean; reopen_until: string | null;
  context: { platform?: string; app_version?: string; screen?: string } | null; messages: Message[];
};

export default async function SupportRequestPage({ params }: { params: Promise<{ id: string }> }) {
  if (!supportEnabled(process.env.SUPPORT_ENABLED)) notFound();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const supabase = await supabaseSession();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/settings/support/${id}`)}`);
  const { data: profile } = await supabase.from("profiles").select("timezone").eq("id", user.id).maybeSingle();
  const timeZone = (profile?.timezone as string | undefined) ?? "Africa/Kigali";

  let r: Detail;
  try {
    r = (await getSupportRequest(id)) as unknown as Detail;
  } catch (e) {
    if (e instanceof SupportError && e.failure.status === 404) notFound(); // not yours, not found, or support switched off
    return (
      <div>
        <PageHeader backHref="/settings/support" title="Support request" />
        <p role="alert" className="rounded-card border border-border-subtle p-4 text-sm">
          This request could not be loaded. Please try again in a moment.
        </p>
      </div>
    );
  }
  // Reading the thread clears the "new reply" marker. A failure here is harmless.
  await markSupportSeen(id).catch(() => undefined);

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        backHref="/settings/support"
        title={r.subject}
        subtitle={`${r.ref} · ${categoryLabel(r.category)} · Opened ${formatZonedDateTime(r.created_at, timeZone)}`}
        action={
          <Badge variant={r.status === "waiting_for_you" ? "attention" : r.status === "resolved" ? "positive" : "neutral"}>
            {statusLabel(r.status)}
          </Badge>
        }
      />
      {r.status === "waiting_for_you" ? (
        <p role="status" className="rounded-card border border-border-subtle bg-surface p-3 text-sm">
          Support needs more information from you. Reply below.
        </p>
      ) : null}
      {r.resolution_summary ? (
        <section aria-label="Resolution" className="rounded-card border border-border-subtle bg-surface p-4">
          <h2 className="text-sm font-semibold text-text-primary">How this was resolved</h2>
          <p className="mt-1 whitespace-pre-wrap text-sm text-text-secondary">{r.resolution_summary}</p>
        </section>
      ) : null}
      {r.context ? (
        <p className="text-xs text-text-muted">
          You chose to share: {Object.values(r.context).join(" · ")}
        </p>
      ) : null}
      <ol aria-label="Conversation" className="flex flex-col gap-3">
        {r.messages.map((m) => (
          <li
            key={m.id}
            className={`max-w-[85%] rounded-card border border-border-subtle p-3 ${m.author === "customer" ? "self-end bg-surface" : "self-start bg-background"}`}
          >
            <p className="text-xs font-medium text-text-muted">
              {m.author === "customer" ? "You" : "OneLedger Support"} · {formatZonedDateTime(m.created_at, timeZone)}
            </p>
            <p className="mt-1 whitespace-pre-wrap break-words text-sm text-text-primary">{m.body}</p>
          </li>
        ))}
      </ol>
      {r.can_reply ? (
        <ThreadForm action={replyAction} requestId={r.id} clientToken={randomUUID()} label="Your reply" submitLabel="Send reply" />
      ) : r.can_reopen ? (
        <section className="flex flex-col gap-2">
          <p className="text-sm text-text-secondary">
            Still need help? You can reopen this request until {r.reopen_until ? formatZonedDateTime(r.reopen_until, timeZone) : "14 days after it was resolved"}.
          </p>
          <ThreadForm action={reopenAction} requestId={r.id} clientToken={randomUUID()} label="What is still wrong?" submitLabel="Reopen request" />
        </section>
      ) : (
        <p className="text-sm text-text-secondary">
          This request is closed. If you still need help, <Link className="text-accent underline" href="/settings/support/new">start a new request</Link>.
        </p>
      )}
    </div>
  );
}

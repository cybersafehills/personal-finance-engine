import Link from "next/link";
import { blockContact, sendReply } from "../app/(console)/customers/support/actions";
import { hoursUntil } from "../lib/console/support";
import { formatDateTime } from "../lib/format";
import { Card, StatusPill, buttonCls, ghostButtonCls, inputCls } from "./ui/primitives";
import { SubmitButton } from "./ui/SubmitButton";

export type Convo = {
  conversation_id: string; state: string; number_masked: string; profile_name: string | null; linked: boolean; blocked: boolean;
  contact_id: string; window_expires_at: string | null; window_open: boolean; can_reply: boolean;
  messages: { id: string; direction: "in" | "out" | "system"; kind: string; status: string; failure_code: string | null; created_at: string; sensitive: boolean; has_media: boolean; media_mime: string | null; body: string | null; sent_by_email: string | null }[];
};

const TICKS: Record<string, string> = { queued: "Queued", sent: "Sent", delivered: "Delivered", read: "Read", failed: "Failed", received: "" };

// Message thread + composer. All rules (window, idempotency, ticket state) are enforced in the
// database; this only reflects them. The send token is fixed per render so a double click sends once.
export function Conversation({ ticketId, convo, canReply, canBlock, token, ticketOpen }: {
  ticketId: string; convo: Convo; canReply: boolean; canBlock: boolean; token: string; ticketOpen: boolean;
}) {
  const hoursLeft = hoursUntil(convo.window_expires_at);
  return (
    <Card title="WhatsApp conversation" subtitle={`${convo.number_masked}${convo.profile_name ? ` · “${convo.profile_name}” (name as sent, unverified)` : ""}`}
      action={<StatusPill tone={convo.window_open ? "positive" : "neutral"}>{convo.window_open ? `Reply window: ~${hoursLeft} h left` : "Window closed: template only"}</StatusPill>}>
      <div className={`mb-3 rounded-control px-3 py-2 text-xs ${convo.linked ? "bg-positive-soft text-positive-ink" : "bg-attention-soft text-attention-ink"}`}>
        {convo.linked
          ? "Number verified as this customer by an in-app code. Still confirm who you are speaking to before discussing the account."
          : "Unverified number. Do not discuss any account details. Never ask for or accept PINs, passwords or full card numbers."}
      </div>
      {convo.blocked ? <p className="mb-3 text-sm text-danger-ink">This number is blocked. Nothing is sent to it and its messages raise nothing.</p> : null}

      <ol className="space-y-2" aria-label="Messages, oldest first">
        {convo.messages.map((m) => (
          <li key={m.id} className={`flex ${m.direction === "in" ? "justify-start" : "justify-end"}`}>
            <div className={`max-w-[85%] rounded-card px-3 py-2 text-sm ${m.direction === "in" ? "bg-surface-muted" : "bg-accent-soft"}`}>
              {m.sensitive && m.body === null ? (
                <p className="text-xs text-attention-ink">May contain a PIN, password or card number. Hidden. <Link href={`/customers/support/${ticketId}?reveal=1`} className="font-medium underline">Reveal (audited)</Link></p>
              ) : m.has_media && !m.body ? <p className="text-text-3">[{m.media_mime ?? "attachment"}]</p>
              : m.kind === "unsupported" ? <p className="text-text-3">[unsupported message type]</p>
              : <p className="whitespace-pre-wrap">{m.body}</p>}
              <p className="mt-1 text-[11px] text-text-3">
                {m.direction === "system" ? "Automatic · " : m.direction === "out" ? `${m.sent_by_email ?? "Staff"} · ` : ""}
                {formatDateTime(m.created_at)}{TICKS[m.status] ? ` · ${TICKS[m.status]}` : ""}{m.failure_code ? ` (${m.failure_code})` : ""}
              </p>
            </div>
          </li>
        ))}
      </ol>

      <div className="mt-4 border-t border-border pt-3">
        {!ticketOpen ? <p className="text-sm text-text-3">This ticket is resolved or closed. Reopen it to reply.</p>
        : convo.blocked ? null
        : !canReply ? <p className="text-sm text-text-3">Your role can read but not reply.</p>
        : !convo.can_reply ? <p className="text-sm text-text-3">WhatsApp replies are switched off, so nothing can be sent.</p>
        : convo.window_open ? (
          <form action={sendReply} className="space-y-2">
            <input type="hidden" name="ticket" value={ticketId} /><input type="hidden" name="conversation" value={convo.conversation_id} /><input type="hidden" name="token" value={token} />
            <textarea name="body" required maxLength={1000} rows={3} aria-label="Reply" className={`${inputCls} h-auto w-full py-2`} placeholder="Write a reply. Never ask for PINs, passwords or full card numbers." />
            <SubmitButton className={buttonCls}>Send reply</SubmitButton>
          </form>
        ) : (
          <form action={sendReply} className="space-y-2">
            <input type="hidden" name="ticket" value={ticketId} /><input type="hidden" name="conversation" value={convo.conversation_id} /><input type="hidden" name="token" value={token} />
            <p className="text-sm text-text-2">The 24-hour window has closed. Only an approved template message can be sent; the customer’s next message reopens the window.</p>
            <select name="template" aria-label="Template" className={`${inputCls} w-full`}>
              <option value="ticket_reply_notice">We replied to your ticket. Reply to continue.</option>
              <option value="ticket_resolved_notice">Your ticket was resolved. Reply if you still need help.</option>
            </select>
            <SubmitButton className={buttonCls}>Send template</SubmitButton>
          </form>
        )}
        {canBlock ? (
          <form action={blockContact} className="mt-3">
            <input type="hidden" name="ticket" value={ticketId} /><input type="hidden" name="contact" value={convo.contact_id} /><input type="hidden" name="blocked" value={String(!convo.blocked)} />
            <SubmitButton className={ghostButtonCls}>{convo.blocked ? "Unblock this number" : "Block this number"}</SubmitButton>
          </form>
        ) : null}
      </div>
    </Card>
  );
}

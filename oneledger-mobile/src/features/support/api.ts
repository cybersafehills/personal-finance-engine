import { bearerGet, bearerPost, type BearerResponse } from "@/api/bearer";

import type { NewRequestDraft, SupportContext } from "./model";

// Support requests over the bearer API (web/app/api/mobile/support). Message
// text goes only to that endpoint: it is never logged, stored in analytics, or
// kept on the device beyond the open screen.

export type SupportSummary = {
  id: string;
  ref: string;
  subject: string;
  category: string;
  status: string;
  updatedAt: string;
  hasUnreadReply: boolean;
  needsYourReply: boolean;
  latest: { author: "customer" | "staff"; preview: string } | null;
};

export type SupportMessage = { id: string; author: "customer" | "staff"; kind: "message" | "resolution"; body: string; createdAt: string };

export type SupportDetail = {
  id: string;
  ref: string;
  subject: string;
  category: string;
  status: string;
  createdAt: string;
  resolutionSummary: string | null;
  canReply: boolean;
  canReopen: boolean;
  reopenUntil: string | null;
  messages: SupportMessage[];
};

export type Outcome<T> = { ok: true; value: T } | { ok: false; message: string; /** Safe to try again with the same draft. */ retryable: boolean; offline: boolean };

const str = (v: unknown): string => (typeof v === "string" ? v : "");
const rec = (v: unknown): Record<string, unknown> | null => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const author = (v: unknown): "customer" | "staff" => (v === "staff" ? "staff" : "customer");

export function parseSummary(raw: unknown): SupportSummary | null {
  const r = rec(raw);
  if (!r || !str(r.id) || !str(r.subject)) return null;
  const latest = rec(r.latest);
  return {
    id: str(r.id),
    ref: str(r.ref),
    subject: str(r.subject),
    category: str(r.category),
    status: str(r.status) || "open",
    updatedAt: str(r.updated_at),
    hasUnreadReply: r.has_unread_reply === true,
    needsYourReply: r.needs_your_reply === true,
    latest: latest ? { author: author(latest.author), preview: str(latest.preview) } : null,
  };
}

export function parseDetail(raw: unknown): SupportDetail | null {
  const r = rec(raw);
  if (!r || !str(r.id)) return null;
  const messages = Array.isArray(r.messages)
    ? r.messages.flatMap((m): SupportMessage[] => {
        const x = rec(m);
        if (!x || !str(x.id)) return [];
        return [{ id: str(x.id), author: author(x.author), kind: x.kind === "resolution" ? "resolution" : "message", body: str(x.body), createdAt: str(x.created_at) }];
      })
    : [];
  return {
    id: str(r.id),
    ref: str(r.ref),
    subject: str(r.subject),
    category: str(r.category),
    status: str(r.status) || "open",
    createdAt: str(r.created_at),
    resolutionSummary: typeof r.resolution_summary === "string" ? r.resolution_summary : null,
    canReply: r.can_reply === true,
    canReopen: r.can_reopen === true,
    reopenUntil: typeof r.reopen_until === "string" ? r.reopen_until : null,
    messages,
  };
}

const OFFLINE = "You seem to be offline. Your message is still here. Send it again when you're connected.";
const GENERIC = "Support is unavailable right now. Please try again shortly.";

/** Maps a failed outcome to words the person can act on. Server text is used only for 4xx answers. */
export function failureOf(result: BearerResponse): Extract<Outcome<never>, { ok: false }> {
  if (result.kind === "network") return { ok: false, message: OFFLINE, retryable: true, offline: true };
  if (result.kind === "no_session") return { ok: false, message: "Please sign in again to contact support.", retryable: false, offline: false };
  if (result.kind !== "response") return { ok: false, message: GENERIC, retryable: false, offline: false };
  const body = rec(result.body);
  const serverMessage = typeof body?.message === "string" && body.message.length <= 200 ? body.message : null;
  if (result.status === 401) return { ok: false, message: "Please sign in again to contact support.", retryable: false, offline: false };
  if (result.status === 403) return { ok: false, message: "Finish two-step verification to contact support.", retryable: false, offline: false };
  if (result.status === 404) return { ok: false, message: serverMessage ?? "Support isn't available yet.", retryable: false, offline: false };
  if (result.status === 429) return { ok: false, message: serverMessage ?? "You've sent a lot of messages. Please wait for support to reply.", retryable: false, offline: false };
  if (result.status >= 400 && result.status < 500) return { ok: false, message: serverMessage ?? GENERIC, retryable: false, offline: false };
  return { ok: false, message: GENERIC, retryable: true, offline: false };
}

async function read<T>(path: string, pick: (body: Record<string, unknown>) => T | null): Promise<Outcome<T>> {
  const result = await bearerGet(path);
  if (result.kind !== "response" || result.status !== 200) return failureOf(result);
  const body = rec(result.body);
  const value = body && body.ok === true ? pick(body) : null;
  return value === null ? { ok: false, message: GENERIC, retryable: true, offline: false } : { ok: true, value };
}

export const loadSupportRequests = () =>
  read("/api/mobile/support", (b) => (Array.isArray(b.requests) ? b.requests.flatMap((r) => parseSummary(r) ?? []) : null));

export const loadSupportRequest = (id: string) =>
  read(`/api/mobile/support/${encodeURIComponent(id)}`, (b) => parseDetail(b.request));

async function send(path: string, payload: unknown): Promise<Outcome<Record<string, unknown>>> {
  const result = await bearerPost(path, payload);
  if (result.kind !== "response" || result.status !== 200) return failureOf(result);
  const body = rec(result.body);
  return body && body.ok === true ? { ok: true, value: body } : { ok: false, message: GENERIC, retryable: true, offline: false };
}

/** `token` is reused for a retry of the SAME draft, so a retry can never open two requests. */
export async function createSupportRequest(draft: NewRequestDraft, token: string, context: SupportContext | null): Promise<Outcome<{ id: string }>> {
  const res = await send("/api/mobile/support", {
    clientToken: token,
    category: draft.category,
    subject: draft.subject.trim(),
    body: draft.body.trim(),
    context,
  });
  if (!res.ok) return res;
  const id = str(rec(res.value.request)?.id);
  return id ? { ok: true, value: { id } } : { ok: false, message: GENERIC, retryable: true, offline: false };
}

export async function sendSupportMessage(id: string, kind: "reply" | "reopen", token: string, body: string): Promise<Outcome<true>> {
  const res = await send(`/api/mobile/support/${encodeURIComponent(id)}`, { action: kind, clientToken: token, body: body.trim() });
  return res.ok ? { ok: true, value: true } : res;
}

/** Best effort: failing to clear the "new reply" marker is not worth telling anyone. */
export async function markSupportSeen(id: string): Promise<void> {
  await bearerPost(`/api/mobile/support/${encodeURIComponent(id)}`, { action: "seen" }).catch(() => undefined);
}

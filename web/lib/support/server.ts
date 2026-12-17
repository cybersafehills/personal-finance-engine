import "server-only";

import { supabaseSession } from "../supabase-session-server";
import { supportFailure, type NewRequestInput, type ReplyInput, type SupportFailure } from "./model";

// In-app support, server side. Every call runs under the signed-in person's own
// session: the database functions scope by auth.uid(), so this layer cannot
// reach anyone else's request even by mistake. Message text is never logged.

export class SupportError extends Error {
  constructor(readonly failure: SupportFailure) {
    super(failure.code);
  }
}

type Row = Record<string, unknown>;

async function call<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const supabase = await supabaseSession();
  const { data, error } = await supabase.rpc(fn, args);
  if (error) {
    const failure = supportFailure(error);
    if (failure.status === 503) console.error(`support ${fn} failed:`, error.code ?? "unknown");
    throw new SupportError(failure);
  }
  return data as T;
}

export const createSupportRequest = (i: NewRequestInput) =>
  call<Row>("support_create_request", {
    p_client_token: i.clientToken,
    p_category: i.category,
    p_subject: i.subject,
    p_body: i.body,
    p_context: i.context,
  });

export const listSupportRequests = () => call<{ rows: Row[] }>("support_my_requests", { p_limit: 50 });
export const getSupportRequest = (id: string) => call<Row>("support_my_request", { p_id: id });
export const markSupportSeen = (id: string) => call<null>("support_mark_seen", { p_id: id });
export const replySupportRequest = (id: string, i: ReplyInput) =>
  call<Row>("support_reply", { p_id: id, p_client_token: i.clientToken, p_body: i.body });
export const reopenSupportRequest = (id: string, i: ReplyInput) =>
  call<Row>("support_reopen", { p_id: id, p_client_token: i.clientToken, p_body: i.body });

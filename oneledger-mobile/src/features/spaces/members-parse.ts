// Answers from the /api/mobile/spaces/* write routes. The server sends a
// fixed, user-facing `message` for every refusal (never database text), so a
// 4xx message can be shown as is; anything else gets a generic line.

import { planRefusalText } from "@/features/plan/limit-message";
import { getMessages } from "@/i18n/messages";

export type WriteFailure = {
  ok: false;
  reason: "unavailable" | "unauthorized" | "mfa_required" | "error";
  message: string;
  /** Set when the Space's plan is full: the plans page helps. */
  plan?: true;
};

export type WriteResult<T extends object = object> = ({ ok: true } & T) | WriteFailure;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

export function parseWriteFailure(status: number, body: unknown): WriteFailure {
  const b = isRecord(body) ? body : {};
  const words = getMessages().spaces.spaces.write;
  if (status === 404 && b.error === "not_found" && typeof b.message === "string") {
    return { ok: false, reason: "error", message: b.message };
  }
  if (status === 404) return { ok: false, reason: "unavailable", message: words.unavailable };
  if (status === 401) return { ok: false, reason: "unauthorized", message: words.signIn };
  if (status === 403 && b.error === "mfa_required") {
    return { ok: false, reason: "mfa_required", message: words.mfa };
  }
  if (status >= 400 && status < 500 && typeof b.message === "string" && b.message) {
    return { ok: false, reason: "error", ...(b.error === "plan_limit_reached" ? { message: planRefusalText(b.message), plan: true as const } : { message: b.message }) };
  }
  return { ok: false, reason: "error", message: words.generic };
}

export function parseSimpleWrite(status: number, body: unknown): WriteResult {
  if (status === 200 && isRecord(body) && body.ok === true) return { ok: true };
  return parseWriteFailure(status, body);
}

export function parseInviteResponse(
  status: number,
  body: unknown,
): WriteResult<{ link: string | null; emailSent: boolean }> {
  if (status === 200 && isRecord(body) && body.ok === true) {
    return {
      ok: true,
      link: typeof body.link === "string" ? body.link : null,
      emailSent: body.emailSent === true,
    };
  }
  return parseWriteFailure(status, body);
}

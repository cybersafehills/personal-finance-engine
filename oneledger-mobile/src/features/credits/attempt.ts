import { failureForStatus, type BearerResponse } from "@/api/bearer";
import { isPlanRefusal } from "@/features/plan/limit-message";
import { getMessages, type Messages } from "@/i18n";

// One paid request = one client token (the server's idempotency key). The rule:
//   - the request got no answer (network error, our own timeout, or a gateway page with no
//     OneLedger envelope): the server may still deliver it, so a retry sends the SAME token and
//     can never be charged twice;
//   - any finished answer (success or refusal): the next attempt gets a NEW token, because a key
//     whose credit hold was given back cannot be charged again.

export type AttemptResult<T> =
  | { ok: true; value: T }
  | { ok: false; message: string; /** true only when no answer arrived: retry with the same token. */ noResponse: boolean; /** The plan or its credits are why. */ plan?: true };

/** The no-answer sentence, in the person's language. */
export const noResponseMessage = (): string => getMessages().paid.attempt.noResponse;

export type PaidService = keyof Messages["paid"]["attempt"]["what"];

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** A response that is not one of ours (proxy or gateway error page): the outcome is unknown. */
function isGatewayPage(status: number, body: unknown): boolean {
  return status >= 500 && !(isRecord(body) && typeof body.ok === "boolean");
}

/**
 * Turns a POST outcome into a result. `service` names it in the catalog; `what` is its English
 * name for the shared failureForStatus (still English). `parse` reads the 200 envelope's
 * `result` and returns either the value or the server's own refusal message.
 */
export function settleAttempt<T>(
  r: BearerResponse,
  parse: (body: Record<string, unknown>) => { ok: true; value: T } | { ok: false; message: string },
  what: string,
  service: PaidService = "lenderSummary",
): AttemptResult<T> {
  const w = getMessages().paid.attempt;
  if (r.kind === "network") return { ok: false, message: w.noResponse, noResponse: true };
  if (r.kind === "no_session") return { ok: false, message: w.signInAgain, noResponse: false };
  if (r.kind === "unconfigured") return { ok: false, message: w.unavailable(w.what[service]), noResponse: false };
  if (r.kind === "space_unsupported") return { ok: false, message: w.spaceUnsupported(w.what[service]), noResponse: false };
  if (isGatewayPage(r.status, r.body)) return { ok: false, message: w.noResponse, noResponse: true };
  if (r.status !== 200 || !isRecord(r.body) || r.body.ok !== true) {
    const message = isRecord(r.body) && typeof r.body.message === "string" && r.body.message
      ? r.body.message
      : r.status === 200 || r.status >= 500
        ? w.generic
        : failureForStatus(r.status, what, r.body).message;
    return { ok: false, message, noResponse: false, ...(isPlanRefusal(message) ? { plan: true as const } : {}) };
  }
  const parsed = parse(r.body);
  return parsed.ok ? parsed : { ok: false, message: parsed.message, noResponse: false, ...(isPlanRefusal(parsed.message) ? { plan: true as const } : {}) };
}

/** The token for the next attempt after `result`. */
export function tokenAfter<T>(result: AttemptResult<T>, current: string, mint: () => string): string {
  return !result.ok && result.noResponse ? current : mint();
}

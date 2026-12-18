import { failureForStatus, type BearerResponse } from "@/api/bearer";

// One paid request = one client token (the server's idempotency key). The rule:
//   - the request got no answer (network error, our own timeout, or a gateway page with no
//     OneLedger envelope): the server may still deliver it, so a retry sends the SAME token and
//     can never be charged twice;
//   - any finished answer (success or refusal): the next attempt gets a NEW token, because a key
//     whose credit hold was given back cannot be charged again.

export type AttemptResult<T> =
  | { ok: true; value: T }
  | { ok: false; message: string; /** true only when no answer arrived: retry with the same token. */ noResponse: boolean };

export const NO_RESPONSE_MESSAGE = "We didn't hear back. Check your connection and try again. You won't be charged twice.";

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** A response that is not one of ours (proxy or gateway error page): the outcome is unknown. */
function isGatewayPage(status: number, body: unknown): boolean {
  return status >= 500 && !(isRecord(body) && typeof body.ok === "boolean");
}

/**
 * Turns a POST outcome into a result. `what` names the service in the singular ("The lender
 * summary"). `parse` reads the 200 envelope's `result` and returns either
 * the value or the server's own refusal message.
 */
export function settleAttempt<T>(
  r: BearerResponse,
  parse: (body: Record<string, unknown>) => { ok: true; value: T } | { ok: false; message: string },
  what: string,
): AttemptResult<T> {
  if (r.kind === "network") return { ok: false, message: NO_RESPONSE_MESSAGE, noResponse: true };
  if (r.kind === "no_session") return { ok: false, message: "Please sign in again.", noResponse: false };
  if (r.kind === "unconfigured") return { ok: false, message: `${what} isn't available yet.`, noResponse: false };
  if (r.kind === "space_unsupported") return { ok: false, message: `${what} can't be created for this Space yet.`, noResponse: false };
  if (isGatewayPage(r.status, r.body)) return { ok: false, message: NO_RESPONSE_MESSAGE, noResponse: true };
  if (r.status !== 200 || !isRecord(r.body) || r.body.ok !== true) {
    const message = isRecord(r.body) && typeof r.body.message === "string" && r.body.message
      ? r.body.message
      : r.status === 200 || r.status >= 500
        ? "Something went wrong. Nothing was charged. Please try again."
        : failureForStatus(r.status, what, r.body).message;
    return { ok: false, message, noResponse: false };
  }
  const parsed = parse(r.body);
  return parsed.ok ? parsed : { ok: false, message: parsed.message, noResponse: false };
}

/** The token for the next attempt after `result`. */
export function tokenAfter<T>(result: AttemptResult<T>, current: string, mint: () => string): string {
  return !result.ok && result.noResponse ? current : mint();
}

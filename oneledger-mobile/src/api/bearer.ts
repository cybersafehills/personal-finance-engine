import { supabase } from "@/api/supabase";
import { config } from "@/lib/config";
import { getRequestedWorkspace } from "@/features/spaces/request-space";
import { echoMatches } from "@/features/spaces/spaces";
import { getMessages } from "@/i18n/messages";

// GET/POST helpers for the web app's bearer-authenticated /api/mobile
// endpoints (inbox, budgets, pay, ...). Sends the user's own Supabase access token; the
// server validates it and runs everything under RLS (docs/mobile-api.md).

export type BearerResponse =
  | { kind: "response"; status: number; body: unknown }
  /** No session, no API base configured, or the network failed. */
  | { kind: "no_session" }
  | { kind: "unconfigured" }
  /** The server did not confirm the requested Space (older server, or access revoked). */
  | { kind: "space_unsupported" }
  | { kind: "network" };

async function bearerRequest(path: string, init: RequestInit = {}): Promise<BearerResponse> {
  if (!supabase || !config.apiBaseUrl) return { kind: "unconfigured" };
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return { kind: "no_session" };
  // Personal (the server default) sends no header.
  const workspaceId = getRequestedWorkspace();

  let response: Response;
  const controller=new AbortController();
  const timeout=init.signal?undefined:setTimeout(()=>controller.abort(),30000);
  try {
    response = await fetch(`${config.apiBaseUrl}${path}`, {
      ...init,
      signal:init.signal??controller.signal,
      headers: {
        ...(init.headers as Record<string, string> | undefined),
        authorization: `Bearer ${token}`,
        ...(workspaceId ? { "x-workspace-id": workspaceId } : {}),
      },
    });
  } catch {
    return { kind: "network" };
  } finally { if(timeout)clearTimeout(timeout); }
  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    // Non-JSON error page; the status alone decides.
  }
  if (response.status === 200 && !echoMatches(workspaceId, body)) {
    return { kind: "space_unsupported" };
  }
  return { kind: "response", status: response.status, body };
}

export function bearerGet(path: string,signal?:AbortSignal): Promise<BearerResponse> {
  return bearerRequest(path,{signal});
}

/** POST a JSON body with the user's own token (the server runs it under RLS, second factor required). */
export function bearerPost(path: string, body: unknown,signal?:AbortSignal): Promise<BearerResponse> {
  return bearerRequest(path, {
    method: "POST",
    signal,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

export type BearerFailure = {
  /** `unavailable`: the endpoint is off or the app isn't configured. */
  reason: "unavailable" | "unauthorized" | "mfa_required" | "error";
  message: string;
  /** Set when the Space's plan is why: the plans page helps, trying again doesn't. */
  plan?: true;
};

/**
 * Maps a non-success HTTP status to something the screen can act on, in the chosen language
 * (the English name of what failed is translated too). Pass the body where the server
 * may refuse because of the Space's plan: that is also a 403, and retrying or two-step verification
 * would not help.
 */
export function failureForStatus(status: number, what: string, body?: unknown): BearerFailure {
  const t = getMessages().account.bearer;
  const name = t.name(what);
  const code = typeof body === "object" && body !== null ? (body as { error?: unknown }).error : null;
  if (status === 403 && code === "plan_feature_unavailable") {
    return { reason: "unavailable", message: t.plan(name), plan: true };
  }
  if (status === 403 && code === "plan_custom_period_unavailable") {
    return { reason: "unavailable", message: t.customPeriod, plan: true };
  }
  if (status === 404) {
    return { reason: "unavailable", message: t.notAvailable(name) };
  }
  if (status === 401) return { reason: "unauthorized", message: t.signIn };
  if (status === 403) {
    return { reason: "mfa_required", message: t.mfa(name) };
  }
  return { reason: "error", message: t.loadFailed(name) };
}

/** Failure for the non-response outcomes of bearerGet. */
export function failureForOutcome(
  outcome: Exclude<BearerResponse, { kind: "response" }>,
  what: string,
): BearerFailure {
  const t = getMessages().account.bearer;
  const name = t.name(what);
  switch (outcome.kind) {
    case "unconfigured":
      return { reason: "unavailable", message: t.notAvailable(name) };
    case "no_session":
      return { reason: "unauthorized", message: t.signIn };
    case "space_unsupported":
      return { reason: "unavailable", message: t.otherSpace(name) };
    case "network":
      return { reason: "error", message: t.loadFailed(name) };
  }
}

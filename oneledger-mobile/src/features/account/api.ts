import { bearerGet, bearerPost, type BearerResponse } from "@/api/bearer";

// Account deletion and data export through the web app's
// /api/mobile/account/* routes (docs/mobile-api.md).

export type DeletionState = {
  /** The server is offering deletion. */
  enabled: boolean;
  /** When the account will be erased; null when nothing is scheduled. */
  scheduledFor: string | null;
};

export type AccountFailure = {
  /** `not_ready`: this server does not have the endpoint yet, or it is off. */
  reason: "not_ready" | "mfa_required" | "unauthorized" | "rejected" | "network";
  message: string;
};

export type DeletionResult = { ok: true; state: DeletionState } | ({ ok: false } & AccountFailure);
export type ExportResult = { ok: true; filename: string; json: string } | ({ ok: false } & AccountFailure);

const NOT_READY = "This isn't available in the app yet.";
const NETWORK = "Couldn't reach OneLedger. Check your connection and try again.";

const record = (value: unknown): Record<string, unknown> =>
  typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};

function failure(outcome: BearerResponse): { ok: false } & AccountFailure {
  if (outcome.kind === "no_session") return { ok: false, reason: "unauthorized", message: "Please sign in again." };
  if (outcome.kind === "unconfigured") return { ok: false, reason: "not_ready", message: NOT_READY };
  if (outcome.kind !== "response") return { ok: false, reason: "network", message: NETWORK };
  const body = record(outcome.body);
  const message = typeof body.message === "string" && body.message !== body.error ? body.message : null;
  if (outcome.status === 404) return { ok: false, reason: "not_ready", message: NOT_READY };
  if (outcome.status === 401) return { ok: false, reason: "unauthorized", message: "Please sign in again." };
  if (body.error === "mfa_required") return { ok: false, reason: "mfa_required", message: "Finish two-step verification first." };
  if (outcome.status === 429) return { ok: false, reason: "rejected", message: "Too many tries. Wait a minute and try again." };
  if (message) return { ok: false, reason: "rejected", message };
  return { ok: false, reason: "network", message: NETWORK };
}

/** Exported for tests. Anything unexpected is a failure, never "nothing scheduled". */
export function parseDeletionResponse(outcome: BearerResponse): DeletionResult {
  if (outcome.kind !== "response" || outcome.status !== 200) return failure(outcome);
  const body = record(outcome.body);
  if (body.ok !== true || typeof body.enabled !== "boolean") return { ok: false, reason: "network", message: NETWORK };
  if (body.request === null) return { ok: true, state: { enabled: body.enabled, scheduledFor: null } };
  const request = record(body.request);
  if (typeof request.status !== "string") return { ok: false, reason: "network", message: NETWORK };
  if (request.status !== "scheduled") return { ok: true, state: { enabled: body.enabled, scheduledFor: null } };
  if (typeof request.scheduledFor !== "string" || Number.isNaN(Date.parse(request.scheduledFor))) {
    return { ok: false, reason: "network", message: NETWORK };
  }
  return { ok: true, state: { enabled: body.enabled, scheduledFor: request.scheduledFor } };
}

export function parseExportResponse(outcome: BearerResponse): ExportResult {
  if (outcome.kind !== "response" || outcome.status !== 200) return failure(outcome);
  const body = record(outcome.body);
  // The name becomes a file name on the phone: letters, digits, dot, dash only.
  if (body.ok !== true || typeof body.filename !== "string" || !/^[a-z0-9-]+\.json$/i.test(body.filename) || typeof body.data !== "object" || body.data === null) {
    return { ok: false, reason: "network", message: NETWORK };
  }
  return { ok: true, filename: body.filename, json: JSON.stringify(body.data, null, 2) };
}

const DELETION = "/api/mobile/account/deletion";

export const fetchDeletion = async () => parseDeletionResponse(await bearerGet(DELETION));
export const scheduleDeletion = async (reason: string) =>
  parseDeletionResponse(await bearerPost(DELETION, { action: "schedule", reason }));
export const cancelDeletion = async () => parseDeletionResponse(await bearerPost(DELETION, { action: "cancel" }));
export const fetchExport = async () => parseExportResponse(await bearerGet("/api/mobile/account/export"));

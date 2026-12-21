// Launch-day activation for accounts created during the pre-launch hold
// (lib/prelaunch.ts). Held accounts are unconfirmed, so when the hold lifts
// each one needs a real "confirm your email" message - proof of inbox
// ownership is what lets them in. This sends it through Supabase Auth's own
// resend (the supported verification flow), never by confirming addresses
// on anyone's behalf.
//
// Pure orchestration with injected dependencies so the retry, dedup and
// failure behaviour is unit-tested (prelaunch-opening_test.ts). The cron
// route (app/api/cron/prelaunch-opening) supplies the real ones.

import { isHeldAccount } from "./prelaunch.ts";

/** app_metadata keys written by this job (service role only). */
export const OPENING_SENT_KEY = "prelaunch_opening_sent_at";
export const OPENING_CLAIM_KEY = "prelaunch_opening_claim_at";
export const OPENING_ERROR_KEY = "prelaunch_opening_error";

/** A claim younger than this means another run is mid-send for that account. */
export const CLAIM_TTL_MS = 15 * 60_000;
export const DEFAULT_BATCH = 25;
export const MAX_BATCH = 100;

export type OpeningUser = {
  id: string;
  email?: string | null;
  email_confirmed_at?: string | null;
  app_metadata?: Record<string, unknown> | null;
};

export type OpeningDeps = {
  listUsers(): Promise<OpeningUser[]>;
  /** Merge `patch` into the user's app_metadata (a null value removes the key). */
  patchMetadata(userId: string, patch: Record<string, unknown>): Promise<void>;
  /** Sends the confirmation email; resolves to an error code on failure. */
  sendConfirmation(email: string): Promise<{ ok: true } | { ok: false; code: string }>;
  now(): Date;
};

export type OpeningResult = {
  dryRun: boolean;
  eligible: number;
  attempted: number;
  sent: number;
  failed: number;
  /** Eligible but not attempted (over the batch size, or claimed by another run). */
  remaining: number;
  /** Redacted per-account outcomes: id prefix only, never an address. */
  outcomes: Array<{ user: string; outcome: "sent" | "failed" | "dry_run"; code?: string }>;
};

export function clampBatch(raw: string | null | undefined): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 1) return DEFAULT_BATCH;
  return Math.min(Math.floor(n), MAX_BATCH);
}

function isEligible(u: OpeningUser, now: Date): boolean {
  if (!u.email || u.email_confirmed_at) return false;
  const meta = u.app_metadata ?? {};
  if (!isHeldAccount(meta)) return false;
  if (typeof meta[OPENING_SENT_KEY] === "string") return false;
  const claim = meta[OPENING_CLAIM_KEY];
  if (typeof claim === "string") {
    const at = Date.parse(claim);
    if (Number.isFinite(at) && now.getTime() - at < CLAIM_TTL_MS) return false;
  }
  return true;
}

export async function runOpening(
  deps: OpeningDeps,
  opts: { batch: number; dryRun: boolean },
): Promise<OpeningResult> {
  const now = deps.now();
  const eligible = (await deps.listUsers()).filter((u) => isEligible(u, now));
  const result: OpeningResult = {
    dryRun: opts.dryRun,
    eligible: eligible.length,
    attempted: 0,
    sent: 0,
    failed: 0,
    remaining: 0,
    outcomes: [],
  };

  if (opts.dryRun) {
    result.remaining = eligible.length;
    result.outcomes = eligible.slice(0, opts.batch).map((u) => ({
      user: u.id.slice(0, 8),
      outcome: "dry_run" as const,
    }));
    return result;
  }

  const batch = eligible.slice(0, opts.batch);
  result.remaining = eligible.length - batch.length;

  for (const user of batch) {
    const tag = user.id.slice(0, 8);
    // Claim first so an overlapping run skips this account.
    await deps.patchMetadata(user.id, { [OPENING_CLAIM_KEY]: now.toISOString() });
    result.attempted++;
    let sent: Awaited<ReturnType<OpeningDeps["sendConfirmation"]>>;
    try {
      sent = await deps.sendConfirmation(user.email!);
    } catch {
      sent = { ok: false, code: "send_threw" };
    }
    if (sent.ok) {
      await deps.patchMetadata(user.id, {
        [OPENING_SENT_KEY]: now.toISOString(),
        [OPENING_CLAIM_KEY]: null,
        [OPENING_ERROR_KEY]: null,
      });
      result.sent++;
      result.outcomes.push({ user: tag, outcome: "sent" });
    } else {
      // Not marked sent: the next run retries it. The failure is recorded.
      await deps.patchMetadata(user.id, {
        [OPENING_CLAIM_KEY]: null,
        [OPENING_ERROR_KEY]: { at: now.toISOString(), code: sent.code },
      });
      result.failed++;
      result.outcomes.push({ user: tag, outcome: "failed", code: sent.code });
    }
  }
  return result;
}

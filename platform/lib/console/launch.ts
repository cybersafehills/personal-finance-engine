// Launch page helpers (app/(console)/platform/launch). The launch switch lives
// in the database (platform_launch_state, changed by console_launch_set);
// emailing held accounts is done by the customer app, which alone can send
// mail: web/app/api/console/launch-opening. Pure, so it is unit-tested.

export type LaunchState = { launched: boolean; launched_at: string | null; updated_at: string };
export type OpeningCounts = { eligible: number; sent: number; failed: number; remaining: number };

/** The word staff must type: LAUNCH to open, HOLD to go back on hold. */
export const confirmWord = (launch: boolean) => (launch ? "LAUNCH" : "HOLD");

export function confirmed(launch: boolean, typed: string): boolean {
  return typed.trim() === confirmWord(launch);
}

export const DEFAULT_BATCH = 25;
export const MAX_BATCH = 100;

export function batchSize(raw: string): number {
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 ? Math.min(n, MAX_BATCH) : DEFAULT_BATCH;
}

const origin = (from = process.env.APP_ORIGIN || process.env.PARTNER_LINK_ORIGIN) =>
  (from || "https://app.oneledger.me").replace(/\/+$/, "");

const PROBLEM: Record<string, string> = {
  not_launched: "OneLedger has not launched yet. Launch first, then send.",
  not_authorized: "You are not allowed to do this. Sign in again, then retry.",
};

/**
 * Asks the customer app to count (dryRun) or email the next batch of held
 * accounts. Returns the counts, or what went wrong. Never sees an address.
 */
export async function openingBatch(
  accessToken: string | undefined,
  opts: { dryRun: boolean; batch?: number },
  send: typeof fetch = fetch,
): Promise<{ ok: true; counts: OpeningCounts } | { ok: false; error: string }> {
  const failed = opts.dryRun ? "Held accounts could not be counted." : "Nothing was confirmed as sent. Try again in a moment.";
  try {
    const response = await send(`${origin()}/api/console/launch-opening`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${accessToken ?? ""}` },
      body: JSON.stringify({ dry_run: opts.dryRun, batch: opts.batch ?? DEFAULT_BATCH }),
      cache: "no-store",
      signal: AbortSignal.timeout(55_000),
    });
    const body = await response.json().catch(() => ({})) as Partial<OpeningCounts> & { error?: string };
    if (!response.ok) return { ok: false, error: PROBLEM[body.error ?? ""] ?? failed };
    const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
    return { ok: true, counts: { eligible: n(body.eligible), sent: n(body.sent), failed: n(body.failed), remaining: n(body.remaining) } };
  } catch {
    return { ok: false, error: failed };
  }
}

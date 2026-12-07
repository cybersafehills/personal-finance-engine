// A hard ceiling on paid AI extraction runs over a rolling 24 hours, per
// workspace and across the whole product. Provider billing alerts only report
// spend; this stops it. A document over the limit stays `queued` and is picked
// up once older runs leave the window. Setting either limit to 0 stops all new
// extractions. Pure, so it is unit-testable with deno.

export const EXTRACTION_WINDOW_MS = 24 * 60 * 60 * 1000;

const DEFAULT_PER_WORKSPACE = 50;
const DEFAULT_GLOBAL = 500;
// Usage is counted from fetched rows, and PostgREST returns at most 1000.
export const MAX_GLOBAL_LIMIT = 1000;

export type ExtractionLimits = { perWorkspace: number; global: number };

function limitFrom(raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw.trim() === "") return fallback;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 ? n : fallback;
}

export function extractionLimits(
  env: { perWorkspace?: string; global?: string },
): ExtractionLimits {
  return {
    perWorkspace: limitFrom(env.perWorkspace, DEFAULT_PER_WORKSPACE),
    global: Math.min(limitFrom(env.global, DEFAULT_GLOBAL), MAX_GLOBAL_LIMIT),
  };
}

export type ExtractionBudget = {
  /** Nothing may run at all. */
  globalExhausted: () => boolean;
  /** Workspaces at their own limit, to leave out of the queue query. */
  exhaustedWorkspaces: () => string[];
  /** Reserves one run; false when it would exceed either limit. */
  take: (workspaceId: string) => boolean;
};

/** `recentRuns` holds one workspace id per run inside the window. */
export function createExtractionBudget(
  recentRuns: readonly string[],
  limits: ExtractionLimits,
): ExtractionBudget {
  let total = recentRuns.length;
  const used = new Map<string, number>();
  for (const id of recentRuns) used.set(id, (used.get(id) ?? 0) + 1);

  const globalExhausted = () =>
    total >= limits.global || limits.perWorkspace === 0;

  return {
    globalExhausted,
    exhaustedWorkspaces: () =>
      [...used].filter(([, n]) => n >= limits.perWorkspace).map(([id]) => id),
    take: (workspaceId) => {
      const n = used.get(workspaceId) ?? 0;
      if (globalExhausted() || n >= limits.perWorkspace) return false;
      used.set(workspaceId, n + 1);
      total += 1;
      return true;
    },
  };
}

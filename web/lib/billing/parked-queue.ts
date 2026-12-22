// Which parked payloads the reprocess worker tries next. On its own so it can be tested without a database.

/**
 * After this many automatic tries (about a week at one run every 10 minutes) a parked payload waits for
 * a person. It stays open, so the 30 and 90 day escalation and the console still show it. To try it
 * again, set its `attempts` back to 0 (docs/billing/unresolved-events.md).
 */
export const PARKED_MAX_ATTEMPTS = 1000;

/** The part of a PostgREST query used here. */
export interface ParkedQuery {
  eq(column: string, value: string): ParkedQuery;
  lt(column: string, value: number): ParkedQuery;
  order(column: string, options: { ascending: boolean }): ParkedQuery;
  limit(count: number): PromiseLike<{ data: unknown; error: unknown }>;
}

/** Open payloads, least-tried first: ones that can never be applied do not hold back new ones. */
export const nextParked = (query: ParkedQuery, limit: number) =>
  query.eq("status", "open").lt("attempts", PARKED_MAX_ATTEMPTS)
    .order("attempts", { ascending: true }).order("id", { ascending: true }).limit(limit);

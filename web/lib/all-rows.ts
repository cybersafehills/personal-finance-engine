// The data API returns at most `max_rows` (1000) rows per request, without an
// error, so an unpaged read used for a total or an export is silently partial.
//
// Pages are keyed on `id`, not on an offset: a row inserted, deleted or merged
// while a long read is in progress moves every later offset, so offset pages can
// count one row twice or skip another. Each row present for the whole read is
// returned exactly once. It is not a snapshot: separate reads can see different
// moments.

type Page<T> = { data: T[] | null; error: { message: string } | null };

/** Sorts before every generated uuid, so the first page starts at the beginning. */
const BEFORE_FIRST_ID = "00000000-0000-0000-0000-000000000000";

/**
 * Every row of a query, in `id` order, or the first `limit`. `page` must apply
 * `.gt("id", after).order("id").limit(1000)`. A short page is not the end: the
 * server may cap below what was asked. A failed page throws rather than
 * returning a partial result.
 */
export async function allRows<T extends { id: string }>(
  page: (after: string) => PromiseLike<Page<T>>,
  limit = Number.POSITIVE_INFINITY,
): Promise<T[]> {
  const rows: T[] = [];
  let after = BEFORE_FIRST_ID;
  while (rows.length < limit) {
    const { data, error } = await page(after);
    if (error) throw new Error(error.message);
    if (!data?.length) break;
    const last = data[data.length - 1].id;
    // A query that ignores `after` would return the same page for ever.
    if (!(last > after)) throw new Error("paged query is not ordered by id");
    rows.push(...data);
    after = last;
  }
  return rows.length > limit ? rows.slice(0, limit) : rows;
}

/** Every row, for figures that must be complete: past `maxRows` it throws. */
export async function completeRows<T extends { id: string }>(
  page: (after: string) => PromiseLike<Page<T>>,
  maxRows = 100_000,
): Promise<T[]> {
  const rows = await allRows(page, maxRows + 1);
  if (rows.length > maxRows) throw new RangeError("financial_coverage_exceeded");
  return rows;
}

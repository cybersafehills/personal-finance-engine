// The data API returns at most `max_rows` (1000) rows per request, without an
// error, so an unpaged read used for a total or an export is silently partial.

type Page<T> = { data: T[] | null; error: { message: string } | null };

/**
 * Every row of an ordered query, or the first `limit`. `page` must apply a
 * stable order and `.range(from, to)`. A short page is not the end: the server
 * may cap below what was asked. A failed page throws rather than returning a
 * partial result.
 */
export async function allRows<T>(
  page: (from: number, to: number) => PromiseLike<Page<T>>,
  limit = Number.POSITIVE_INFINITY,
): Promise<T[]> {
  const rows: T[] = [];
  while (rows.length < limit) {
    const size = Math.min(1000, limit - rows.length);
    const { data, error } = await page(rows.length, rows.length + size - 1);
    if (error) throw new Error(error.message);
    if (!data?.length) break;
    rows.push(...data);
  }
  return rows;
}

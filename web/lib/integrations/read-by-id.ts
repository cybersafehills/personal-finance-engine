// The data API returns at most `max_rows` rows per request without an error.

type Page<T> = { data: T[] | null; error: { message: string } | null };

/**
 * Every row, paged by ascending id. `page` returns rows with id greater than
 * `after` (all rows when null), ordered by id. Only an empty page ends the read,
 * as the server may cap below what was asked. A failed page throws.
 */
export async function readAllById<T extends { id: string }>(
  page: (after: string | null) => PromiseLike<Page<T>>,
): Promise<T[]> {
  const rows: T[] = [];
  let after: string | null = null;
  for (;;) {
    const { data, error } = await page(after);
    if (error) throw new Error(error.message);
    if (!data?.length) return rows;
    rows.push(...data);
    after = data[data.length - 1].id;
  }
}

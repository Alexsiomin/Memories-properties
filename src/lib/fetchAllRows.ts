/**
 * Supabase/PostgREST caps every request at a server-configured max row count
 * (1000 rows on this project), no matter what .select()/.limit() asks for —
 * a plain single-request fetch silently drops everything past that cutoff
 * once a table holds more rows than the cap. This pulls every row in
 * page-size batches (via .range()) until a batch comes back short, so the
 * public site never silently truncates listings as the catalog grows.
 *
 * `build` must apply a deterministic order (including a tiebreaker column,
 * e.g. `.order('sort_order').order('id')`) before calling `.range(from, to)`,
 * since paging over an unstable order can skip or duplicate rows across
 * page boundaries.
 */
export async function fetchAllRows<T = any>(
  build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
  pageSize = 1000,
): Promise<T[]> {
  const all: T[] = [];
  let from = 0;
  // Safety cap (50 * 1000 = 50k rows) so a bug elsewhere can't spin this into
  // an infinite loop against the database.
  for (let page = 0; page < 50; page++) {
    const { data, error } = await build(from, from + pageSize - 1);
    if (error) throw new Error(error.message);
    if (!data || data.length === 0) break;
    all.push(...data);
    if (data.length < pageSize) break;
    from += pageSize;
  }
  return all;
}

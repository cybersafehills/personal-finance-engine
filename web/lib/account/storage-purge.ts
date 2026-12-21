// Removes the files queued by erase_account() (20270304000000). No framework
// imports: unit-tested with `deno test`. A row leaves the queue only after
// the Storage API accepted the removal, so a failure is retried next tick.

export type PurgeRow = { bucket_id: string; object_path: string };

export type PurgeStore = {
  next(limit: number): Promise<PurgeRow[]>;
  remove(bucket: string, paths: string[]): Promise<{ error: string | null }>;
  forget(bucket: string, paths: string[]): Promise<{ error: string | null }>;
};

// The delete filter travels in the URL, so the batch stays small.
export const PURGE_BATCH = 100;

export async function purgeQueuedFiles(
  store: PurgeStore,
): Promise<{ removed: number; failed: number }> {
  const byBucket = new Map<string, string[]>();
  for (const row of await store.next(PURGE_BATCH)) {
    byBucket.set(row.bucket_id, [
      ...(byBucket.get(row.bucket_id) ?? []),
      row.object_path,
    ]);
  }

  let removed = 0;
  let failed = 0;
  for (const [bucket, paths] of byBucket) {
    // Removing a path that no longer exists is not an error.
    const gone = await store.remove(bucket, paths);
    const forgotten = gone.error ? gone : await store.forget(bucket, paths);
    if (forgotten.error) {
      // Paths hold account ids, so only the bucket is logged.
      console.error("storage purge failed:", bucket, forgotten.error);
      failed += paths.length;
    } else {
      removed += paths.length;
    }
  }
  return { removed, failed };
}

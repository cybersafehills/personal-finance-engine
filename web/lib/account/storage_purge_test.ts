import { assertEquals } from "jsr:@std/assert@1";
import { purgeQueuedFiles, type PurgeRow, type PurgeStore } from "./storage-purge.ts";

function store(rows: PurgeRow[], failingBucket?: string) {
  const forgotten: string[] = [];
  const s: PurgeStore = {
    next: () => Promise.resolve(rows),
    remove: (bucket) =>
      Promise.resolve({ error: bucket === failingBucket ? "boom" : null }),
    forget: (bucket, paths) => {
      forgotten.push(...paths.map((p) => `${bucket}/${p}`));
      return Promise.resolve({ error: null });
    },
  };
  return { s, forgotten };
}

Deno.test("removes each bucket's files and clears them from the queue", async () => {
  const { s, forgotten } = store([
    { bucket_id: "a", object_path: "1" },
    { bucket_id: "b", object_path: "2" },
    { bucket_id: "a", object_path: "3" },
  ]);
  assertEquals(await purgeQueuedFiles(s), { removed: 3, failed: 0 });
  assertEquals(forgotten.sort(), ["a/1", "a/3", "b/2"]);
});

Deno.test("keeps a failed bucket's files queued for the next tick", async () => {
  const { s, forgotten } = store([
    { bucket_id: "a", object_path: "1" },
    { bucket_id: "b", object_path: "2" },
  ], "a");
  assertEquals(await purgeQueuedFiles(s), { removed: 1, failed: 1 });
  assertEquals(forgotten, ["b/2"]);
});

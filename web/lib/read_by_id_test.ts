import { assertEquals, assertRejects } from "jsr:@std/assert@1";
import { readAllById } from "./integrations/read-by-id.ts";

/** A server holding `total` rows that returns at most `cap` per request. */
function server(total: number, cap: number) {
  const all = Array.from({ length: total }, (_, i) => ({ id: String(i).padStart(6, "0") }));
  return (after: string | null) =>
    Promise.resolve({ data: all.filter((r) => after === null || r.id > after).slice(0, cap), error: null });
}

Deno.test("reads every row around and beyond the server cap", async () => {
  for (const total of [0, 999, 1000, 1001, 2500]) {
    const rows = await readAllById(server(total, 1000));
    assertEquals(rows.length, total);
    assertEquals(new Set(rows.map((r) => r.id)).size, total);
  }
});

Deno.test("a short page is not the end", async () => {
  assertEquals((await readAllById(server(1200, 500))).length, 1200);
});

Deno.test("a failed page throws instead of returning part of the ledger", async () => {
  const first = server(1500, 1000);
  await assertRejects(
    () => readAllById((after) => after ? Promise.resolve({ data: null, error: { message: "boom" } }) : first(after)),
    Error,
    "boom",
  );
});

Deno.test("rows written mid-read are neither skipped nor repeated", async () => {
  const table = Array.from({ length: 2500 }, (_, i) => ({ id: `b${String(i).padStart(6, "0")}` }));
  const original = table.map((r) => r.id);
  let writes = 0;
  const rows = await readAllById((after) => {
    const data = table.filter((r) => after === null || r.id > after)
      .sort((a, b) => a.id.localeCompare(b.id)).slice(0, 1000);
    // Between pages, one row arrives before the cursor and one after it.
    table.push({ id: `a${writes}` }, { id: `c${writes++}` });
    return Promise.resolve({ data: [...data], error: null });
  });
  const ids = rows.map((r) => r.id);
  assertEquals(new Set(ids).size, ids.length);
  assertEquals(original.filter((id) => !ids.includes(id)), []);
});

Deno.test("more rows than the limit throws instead of truncating", async () => {
  assertEquals((await readAllById(server(2000, 1000), 2000)).length, 2000);
  await assertRejects(() => readAllById(server(2001, 1000), 2000), Error, "More than 2000 rows.");
});

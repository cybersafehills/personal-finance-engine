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

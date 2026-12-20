import { assertEquals, assertRejects } from "jsr:@std/assert@1";

import { allRows, completeRows } from "./all-rows.ts";

const id = (n: number) => `10000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
type Row = { id: string };

/** A table behind an API that never returns more than `cap` rows. */
function capped(total: number, cap = 1000) {
  const table: Row[] = Array.from({ length: total }, (_, i) => ({ id: id(i + 1) }));
  const page = (after: string) =>
    Promise.resolve({ data: table.filter((r) => r.id > after).slice(0, cap), error: null });
  return { table, page };
}

for (const total of [0, 999, 1000, 1001, 2500]) {
  Deno.test(`reads all ${total} rows past the request cap`, async () => {
    assertEquals((await allRows(capped(total).page)).length, total);
  });
}

Deno.test("reads all rows when the server caps lower than asked", async () => {
  assertEquals((await allRows(capped(950, 100).page)).length, 950);
});

Deno.test("stops at the caller's limit, above the request cap", async () => {
  assertEquals((await allRows(capped(20000).page, 10000)).length, 10000);
});

Deno.test("rows added or removed during the read neither repeat nor skip others", async () => {
  const { table, page } = capped(2500);
  let pages = 0;
  const rows = await allRows((after) => {
    if (++pages === 2) {
      table.shift(); // an already-read row disappears
      table.unshift({ id: id(0) }); // and one appears behind the cursor
    }
    return page(after);
  });
  assertEquals(rows.map((r) => r.id), Array.from({ length: 2500 }, (_, i) => id(i + 1)));
});

Deno.test("a failed page is an error, not a smaller total", async () => {
  const { page } = capped(1500);
  let pages = 0;
  await assertRejects(
    () =>
      allRows((after) =>
        ++pages === 1 ? page(after) : Promise.resolve({ data: null, error: { message: "boom" } })
      ),
    Error,
    "boom",
  );
});

Deno.test("a query that ignores the cursor fails instead of looping", async () => {
  await assertRejects(
    () => allRows(() => Promise.resolve({ data: [{ id: id(1) }], error: null })),
    Error,
    "not ordered by id",
  );
});

Deno.test("a complete read refuses to stop quietly at its ceiling", async () => {
  assertEquals((await completeRows(capped(1001).page, 1001)).length, 1001);
  await assertRejects(() => completeRows(capped(1002).page, 1001), RangeError, "coverage");
});

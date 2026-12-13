import { assertEquals, assertRejects } from "jsr:@std/assert@1";

import { allRows } from "./all-rows.ts";

/** An API that never returns more than `cap` rows, whatever is asked. */
function capped(total: number, cap = 1000) {
  const source = Array.from({ length: total }, (_, i) => i);
  return (from: number, to: number) =>
    Promise.resolve({
      data: source.slice(from, Math.min(to + 1, from + cap)),
      error: null,
    });
}

for (const total of [0, 999, 1000, 1001, 2500]) {
  Deno.test(`reads all ${total} rows past the request cap`, async () => {
    assertEquals((await allRows(capped(total))).length, total);
  });
}

Deno.test("reads all rows when the server caps lower than asked", async () => {
  assertEquals((await allRows(capped(950, 100))).length, 950);
});

Deno.test("stops at the caller's limit, above the request cap", async () => {
  assertEquals((await allRows(capped(20000), 10000)).length, 10000);
});

Deno.test("a failed page is an error, not a smaller total", async () => {
  await assertRejects(
    () =>
      allRows((from) =>
        Promise.resolve(
          from === 0
            ? { data: [1], error: null }
            : { data: null, error: { message: "boom" } },
        )
      ),
    Error,
    "boom",
  );
});

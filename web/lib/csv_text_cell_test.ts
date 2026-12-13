import { assertEquals } from "jsr:@std/assert@1";

import { neutralizeTextCell } from "./integrations/export/csv-safe.ts";

Deno.test("formula-like text is stored as literal text", () => {
  assertEquals(neutralizeTextCell('=HYPERLINK("x")'), "'=HYPERLINK(\"x\")");
  assertEquals(neutralizeTextCell("+1+2"), "'+1+2");
  assertEquals(neutralizeTextCell("@SUM(A1)"), "'@SUM(A1)");
  assertEquals(neutralizeTextCell("-2+3"), "'-2+3");
});

Deno.test("plain figures and ordinary names are unchanged", () => {
  assertEquals(neutralizeTextCell("-500"), "-500");
  assertEquals(neutralizeTextCell("12.50"), "12.50");
  assertEquals(neutralizeTextCell("Groceries"), "Groceries");
});

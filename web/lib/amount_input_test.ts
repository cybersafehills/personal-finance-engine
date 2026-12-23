import { assertEquals } from "jsr:@std/assert@1";
import { readAmount } from "../shared/amount-input.ts";

const read = (text: string, decimals: number) => {
  const r = readAmount(text, decimals);
  return r.ok ? r.minor : r.reason;
};

Deno.test("no decimals: exact threes are thousands, whichever separator", () => {
  for (const [text, minor] of [
    ["5000", 5000n],
    ["5.000", 5000n],
    ["5,000", 5000n],
    ["5 000", 5000n],
    ["5\u00a0000", 5000n],
    ["5\u202f000", 5000n],
    ["25.000", 25000n],
    ["1.500", 1500n],
    ["1.234.567", 1234567n],
    ["1,234,567", 1234567n],
    [" 78 900 ", 78900n],
    ["0", 0n],
  ] as const) assertEquals(read(text, 0), minor, text);
});

Deno.test("no decimals: everything else is refused, never rounded", () => {
  for (
    const text of ["12.50", "12,50", "1.50", "5.00", "10.0", "0.500", "5 00", "1,234.567", "1.2.3", "5000.000", "12.", "1,00,000"]
  ) assertEquals(read(text, 0), "fraction", text);
});

Deno.test("with decimals: a comma or a dot is the decimal mark", () => {
  for (const [text, minor] of [
    ["12.50", 1250n],
    ["12,50", 1250n],
    ["12,5", 1250n],
    ["0,09", 9n],
    ["12", 1200n],
    ["5000", 500000n],
    ["5 000", 500000n],
    ["1,234.50", 123450n],
    ["1.234,50", 123450n],
    ["1\u00a0234,50", 123450n],
    ["1.234.567", 123456700n],
    ["1,234,567.8", 123456780n],
  ] as const) assertEquals(read(text, 2), minor, text);
});

Deno.test("with decimals: an amount that reads two ways is refused as unclear", () => {
  for (const text of ["5.000", "5,000", "1.005", "12,340"]) assertEquals(read(text, 2), "unclear", text);
  for (const text of ["0.500", "12.3456", "1,234.567", "1,23,45", "5000,000", "12."]) assertEquals(read(text, 2), "format", text);
});

Deno.test("junk, empty and negative say which they are", () => {
  for (const decimals of [0, 2]) {
    assertEquals(read("  ", decimals), "empty");
    assertEquals(read("-500", decimals), "negative");
    assertEquals(read("\u2212500", decimals), "negative");
    for (const text of ["abc", "1e5", ".5", "٣٤", "5k", "RWF 5"]) assertEquals(read(text, decimals), "format", text);
  }
});

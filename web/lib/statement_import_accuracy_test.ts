// Accuracy cases for statement import: each one is a way a file could be saved
// with the wrong amount, direction or date. All data is synthetic.
import { assertEquals } from "jsr:@std/assert@1";
import {
  type ColumnMapping,
  guessMapping,
  normalizeStatementRows,
  parseAmount,
  parseStatementDate,
} from "./statement-import.ts";
import { linesToRows } from "./pdf-statement.ts";
import * as edge from "../../supabase/functions/_shared/statement-parse.ts";

const mapped = (headers: string[]) => guessMapping(headers) as ColumnMapping;
const summary = (headers: string[], rows: string[][]) =>
  normalizeStatementRows(rows, mapped(headers)).rows.map((r) => [
    r.direction,
    r.amount_minor,
  ]);

Deno.test("a date or a reference is never read as an amount", () => {
  for (
    const text of ["2026-08-01", "01/08/2026", "TX12345", "07******90", "12:30"]
  ) {
    assertEquals(parseAmount(text), null, text);
  }
});

Deno.test("decimal and grouping styles keep their magnitude", () => {
  const minor = (s: string) => parseAmount(s)?.minor ?? null;
  assertEquals(minor("1.234,00"), 1234);
  assertEquals(minor("1.234.567"), 1234567);
  assertEquals(minor("12,50"), 13);
  assertEquals(minor("RWF 1,234.00"), 1234);
  assertEquals(minor("1 234 FRW"), 1234);
  // Could be 1234 or 1.234: not guessed.
  assertEquals(minor("1.234"), null);
});

Deno.test("Dr, trailing minus and parentheses are money out", () => {
  for (const s of ["1,000 DR", "1,000Dr", "1,000-", "(1,000)", "-RWF 1,000"]) {
    assertEquals(parseAmount(s)?.negative, true, s);
  }
  assertEquals(parseAmount("1,000 CR")?.negative, false);
});

Deno.test("separate debit and credit columns are read as out and in", () => {
  assertEquals(
    summary(
      ["Date", "Description", "Debit", "Credit", "Balance"],
      [
        ["01/08/2026", "Rent", "200,000", "", "300,000"],
        ["02/08/2026", "Salary", "0.00", "450,000", "750,000"],
      ],
    ),
    [["out", 200000], ["in", 450000]],
  );
});

Deno.test("direction words are read as words, not fragments", () => {
  assertEquals(
    summary(
      ["Date", "Description", "Type", "Amount"],
      [
        ["01/08/2026", "a", "Payment received", "100"],
        ["01/08/2026", "b", "Cash-in", "200"],
        ["01/08/2026", "c", "Incoming payment", "300"],
        ["01/08/2026", "d", "Payment", "400"],
        ["01/08/2026", "e", "Withdrawal", "500"],
        ["01/08/2026", "f", "Reversal of payment", "600"],
        ["01/08/2026", "g", "Transfer", "700"],
      ],
    ),
    [["in", 100], ["in", 200], ["in", 300], ["out", 400], ["out", 500]],
  );
});

Deno.test("unsigned amounts are reported as having no direction", () => {
  const result = normalizeStatementRows(
    [["01/08/2026", "Shop", "5,000"], ["02/08/2026", "Shop", "6,000"]],
    { ...mapped(["Date", "Description", "Amount"]), directionStrategy: "sign" },
  );
  assertEquals(result.directionUnknown, true);
});

Deno.test("an id column is not taken from 'Paid In'", () => {
  assertEquals(
    guessMapping(["Date", "Details", "Paid In", "Paid Out"]).externalRef,
    null,
  );
});

Deno.test("dates: dashes, month names and Kigali wall-clock times", () => {
  assertEquals(
    parseStatementDate("31-08-2026", "dmy"),
    "2026-08-31T00:00:00.000Z",
  );
  assertEquals(
    parseStatementDate("31 Aug 2026", "dmy"),
    "2026-08-31T00:00:00.000Z",
  );
  assertEquals(
    parseStatementDate("Aug 31, 2026", "dmy"),
    "2026-08-31T00:00:00.000Z",
  );
  // 23:30 in Kigali on 31 August stays in August.
  assertEquals(
    parseStatementDate("2026-08-31 23:30", "iso"),
    "2026-08-31T21:30:00.000Z",
  );
  assertEquals(
    parseStatementDate("2026-08-31T23:30:00Z", "iso"),
    "2026-08-31T23:30:00.000Z",
  );
  assertEquals(parseStatementDate("500", "dmy"), null);
});

Deno.test("PDF lines: a small amount is not replaced by the running balance", () => {
  assertEquals(
    linesToRows(["01/08/2026   Airtime   500   12,300"]).rows[0][2],
    "500",
  );
  assertEquals(
    linesToRows(["01/08/2026   Rent   200,000 DR   12,300"]).rows[0][2],
    "200,000 DR",
  );
});

Deno.test("the email parser reads files the same way as the app", () => {
  const headers = ["Date", "Details", "Debit", "Credit"];
  const rows = [
    ["31-08-2026 23:30", "a", "1.234,00", ""],
    ["01 Sep 2026", "b", "", "5,000"],
    ["2026-09-01", "c", "2026-09-01", ""],
  ];
  assertEquals(
    edge.normalizeStatementRows(
      rows,
      edge.guessMapping(headers) as edge.ColumnMapping,
    ),
    normalizeStatementRows(rows, mapped(headers)),
  );
});

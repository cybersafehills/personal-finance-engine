// Deno-side statement parsing for the inbound-email function (ADR 0018
// Slice B). This is a faithful port of the browser-side pure modules the
// manual CSV/PDF import already uses:
//   - web/lib/csv.ts            -> parseCsv
//   - web/lib/statement-import.ts -> parseAmount / parseStatementDate /
//                                    normalizeStatementRow(s) / guessMapping
// plus a small plain-text-body -> rows helper (linesToRows) equivalent to
// the one web/lib/pdf-statement.ts uses for a PDF text layer.
//
// Keep this in sync with those files by hand - the shapes are covered by
// supabase/functions/_shared/tests/statement_parse_test.ts and, on the
// web side, web/lib/*_test.ts. The RPC re-validates every row regardless.

// ===========================================================================
// CSV  (port of web/lib/csv.ts)
// ===========================================================================

export type ParsedCsv = {
  headers: string[];
  rows: string[][];
};

export function parseCsv(input: string): ParsedCsv {
  const text = input.replace(/^﻿/, "");
  const records: string[][] = [];
  let field = "";
  let record: string[] = [];
  let inQuotes = false;
  let i = 0;

  const pushField = () => {
    record.push(field);
    field = "";
  };
  const pushRecord = () => {
    pushField();
    records.push(record);
    record = [];
  };

  while (i < text.length) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i += 1;
        continue;
      }
      field += ch;
      i += 1;
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
      i += 1;
      continue;
    }
    if (ch === ",") {
      pushField();
      i += 1;
      continue;
    }
    if (ch === "\r") {
      if (text[i + 1] === "\n") i += 1;
      pushRecord();
      i += 1;
      continue;
    }
    if (ch === "\n") {
      pushRecord();
      i += 1;
      continue;
    }
    field += ch;
    i += 1;
  }

  if (field.length > 0 || record.length > 0) {
    pushRecord();
  }

  while (
    records.length > 0 &&
    records[records.length - 1].every((c) => c.trim() === "")
  ) {
    records.pop();
  }

  if (records.length === 0) {
    return { headers: [], rows: [] };
  }

  const [headerRecord, ...rest] = records;
  const headers = headerRecord.map((h) => h.trim());
  const rows = rest.filter((r) => r.some((c) => c.trim() !== ""));
  return { headers, rows };
}

// ===========================================================================
// Row normalizers  (port of web/lib/statement-import.ts)
// ===========================================================================

export type DirectionStrategy =
  | "column" // a column holds "in"/"out" (or debit/credit, +/-)
  | "debit_credit" // separate money-out and money-in amount columns
  | "sign" // one signed amount column: negative = out, positive = in
  | "all_out" // every row is money out (e.g. a card-spend statement)
  | "all_in";

export type DateOrder = "iso" | "dmy" | "mdy";

export type ColumnMapping = {
  date: number;
  amount: number;
  counterparty: number | null;
  externalRef: number | null;
  directionStrategy: DirectionStrategy;
  directionColumn: number | null;
  dateOrder: DateOrder;
  /** Used by the "debit_credit" strategy instead of `amount`. */
  debitColumn?: number | null;
  creditColumn?: number | null;
};

export type NormalizedStatementRow = {
  occurred_at: string;
  amount_minor: number;
  direction: "in" | "out" | "neutral";
  counterparty: string | null;
  external_ref: string | null;
  /** The file gave a Kigali wall-clock time, so occurred_at is converted. */
  local_time?: true;
};

// Direction words are matched as whole words. A specific word ("received",
// "debit") outranks the vague "payment"; contradictory or reversal wording is
// left unreadable rather than guessed.
const OUT_WORDS = [
  "out",
  "outgoing",
  "debit",
  "dr",
  "withdrawal",
  "sent",
  "paid",
];
const IN_WORDS = ["in", "incoming", "credit", "cr", "deposit", "received"];
const UNCLEAR_WORDS = ["reversal", "reversed", "refund", "refunded"];

/**
 * RWF is a zero-decimal currency, so the minor unit is the whole number.
 * Accepts one amount only - optional currency code, sign, parentheses or
 * Dr/Cr marker, and thousands separators. Anything else (a date, a reference,
 * a masked number, an ambiguous "1.234") returns null.
 * `signed` says whether the text itself states the direction.
 */
export function parseAmount(
  raw: string,
): { minor: number; negative: boolean; signed: boolean } | null {
  let s = raw.replace(/\u00a0|\u202f/g, " ").replace(/\u2212/g, "-").trim();
  if (!s) return null;

  let negative = false;
  let signed = false;
  const currency = /^(?:RWF|FRW|RF)\s*|\s*(?:RWF|FRW|RF)$/i;
  s = s.replace(currency, "").trim();

  const marker = s.match(/\s*(DR|CR)\.?$/i);
  if (marker) {
    signed = true;
    negative = marker[1].toUpperCase() === "DR";
    s = s.slice(0, marker.index).replace(currency, "").trim();
  }
  if (/^\(.*\)$/.test(s)) {
    negative = signed = true;
    s = s.slice(1, -1).trim();
  }
  if (/^[-+]/.test(s) || s.endsWith("-")) {
    signed = true;
    if (s.startsWith("-") || s.endsWith("-")) negative = true;
    s = s.replace(/^[-+]|-$/g, "").trim();
  }
  s = s.replace(currency, "").trim();

  let digits: string;
  if (/^\d{1,3}(?:([, '])\d{3})(?:\1\d{3})*(?:\.\d{1,2})?$/.test(s)) {
    digits = s.replace(/[, ']/g, ""); // 1,234,567.00
  } else if (
    /^\d{1,3}(?:\.\d{3})+,\d{1,2}$/.test(s) ||
    /^\d{1,3}(?:\.\d{3}){2,}$/.test(s)
  ) {
    digits = s.replace(/\./g, "").replace(",", "."); // 1.234,00
  } else if (/^\d+(?:[.,]\d{1,2})?$/.test(s)) {
    digits = s.replace(",", ".");
  } else {
    return null;
  }

  const minor = Math.round(Number(digits));
  if (!Number.isSafeInteger(minor)) return null;
  return { minor, negative, signed };
}

const MONTHS = [
  "jan",
  "feb",
  "mar",
  "apr",
  "may",
  "jun",
  "jul",
  "aug",
  "sep",
  "oct",
  "nov",
  "dec",
];
// Rwanda is UTC+2 all year.
const KIGALI_OFFSET_MS = 2 * 60 * 60 * 1000;
const TIME = "(?:[ T](\\d{1,2}):(\\d{2})(?::(\\d{2})(?:\\.\\d+)?)?)?";

/**
 * Accepts yyyy-mm-dd, day/month-first numeric dates and named months, each
 * with an optional time. A time without a zone is Kigali wall-clock time. A
 * date alone (or midnight) stays at UTC midnight of that calendar day.
 * Returns an ISO 8601 string or null - never an engine guess.
 */
export function parseStatementDate(
  raw: string,
  order: DateOrder,
): string | null {
  return readDate(raw, order)?.iso ?? null;
}

function readDate(
  raw: string,
  order: DateOrder,
): { iso: string; localTime: boolean } | null {
  const s = raw.trim();
  if (!s) return null;

  let y: number, mo: number, d: number;
  let m: RegExpMatchArray | null;
  if ((m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/))) {
    [y, mo, d] = [+m[1], +m[2], +m[3]];
  } else if (
    (m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})(?!\d)/))
  ) {
    [d, mo] = order === "mdy" ? [+m[2], +m[1]] : [+m[1], +m[2]];
    y = +m[3];
  } else if (
    (m = s.match(/^(\d{1,2})[- ]([A-Za-z]{3,9})\.?[- ,]+(\d{4}|\d{2})(?!\d)/))
  ) {
    [d, mo, y] = [+m[1], monthNumber(m[2]), +m[3]];
  } else if ((m = s.match(/^([A-Za-z]{3,9})\.? (\d{1,2}),? (\d{4})/))) {
    [mo, d, y] = [monthNumber(m[1]), +m[2], +m[3]];
  } else {
    return null;
  }
  if (y < 100) y += 2000;
  const rest = s.slice(m[0].length);

  const time = rest.match(
    new RegExp("^,?" + TIME + "\\s*(Z|[+-]\\d{2}:?\\d{2})?$", "i"),
  );
  if (!time) return null;
  const [, h = "0", mi = "0", se = "0", zone] = time;
  const wall = utcFrom(y, mo, d, +h, +mi, +se);
  if (wall === null) return null;

  if (zone) {
    const offset = zone.toUpperCase() === "Z"
      ? 0
      : (zone.startsWith("-") ? -1 : 1) *
        (+zone.slice(1, 3) * 60 + +zone.slice(-2)) * 60_000;
    return { iso: new Date(wall - offset).toISOString(), localTime: false };
  }
  if (+h === 0 && +mi === 0 && +se === 0) {
    return { iso: new Date(wall).toISOString(), localTime: false };
  }
  return {
    iso: new Date(wall - KIGALI_OFFSET_MS).toISOString(),
    localTime: true,
  };
}

function monthNumber(name: string): number {
  return MONTHS.indexOf(name.slice(0, 3).toLowerCase()) + 1;
}

function utcFrom(
  y: number,
  mo: number,
  d: number,
  h: number,
  mi: number,
  se: number,
): number | null {
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59 || se > 59) {
    return null;
  }
  const dt = new Date(Date.UTC(y, mo - 1, d, h, mi, se));
  // Reject rollovers (e.g. 31/02).
  if (dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return dt.getTime();
}

/** The calendar day in Rwanda of an occurred_at, for previews. */
export function statementDay(iso: string): string {
  return new Date(Date.parse(iso) + KIGALI_OFFSET_MS).toISOString().slice(
    0,
    10,
  );
}

function directionFromWord(raw: string): "in" | "out" | null {
  const value = raw.trim().toLowerCase();
  if (value === "+") return "in";
  if (value === "-") return "out";
  const words = value.split(/[^a-z]+/);
  if (words.some((w) => UNCLEAR_WORDS.includes(w))) return null;
  const out = words.some((w) => OUT_WORDS.includes(w));
  const incoming = words.some((w) => IN_WORDS.includes(w));
  if (out !== incoming) return out ? "out" : "in";
  if (out && incoming) return null;
  return words.includes("payment") ? "out" : null;
}

export function normalizeStatementRow(
  cells: string[],
  mapping: ColumnMapping,
): NormalizedStatementRow | null {
  const cell = (i: number | null | undefined) =>
    i === null || i === undefined || i < 0 || i >= cells.length ? "" : cells[i];

  const date = readDate(cell(mapping.date), mapping.dateOrder);
  if (!date) return null;

  let amount: ReturnType<typeof parseAmount>;
  let direction: "in" | "out";
  if (mapping.directionStrategy === "debit_credit") {
    const debit = parseAmount(cell(mapping.debitColumn));
    const credit = parseAmount(cell(mapping.creditColumn));
    const hasDebit = !!debit && debit.minor > 0;
    const hasCredit = !!credit && credit.minor > 0;
    // Exactly one side, or the line is not saved.
    if (hasDebit === hasCredit) return null;
    amount = hasDebit ? debit : credit;
    direction = hasDebit ? "out" : "in";
  } else {
    amount = parseAmount(cell(mapping.amount));
    if (!amount) return null;
    switch (mapping.directionStrategy) {
      case "all_out":
        direction = "out";
        break;
      case "all_in":
        direction = "in";
        break;
      case "sign":
        direction = amount.negative ? "out" : "in";
        break;
      case "column": {
        const d = directionFromWord(cell(mapping.directionColumn));
        if (!d) return null;
        direction = d;
        break;
      }
    }
  }

  const counterpartyRaw = cell(mapping.counterparty).trim();
  const externalRefRaw = cell(mapping.externalRef).trim();

  return {
    occurred_at: date.iso,
    amount_minor: amount!.minor,
    direction,
    counterparty: counterpartyRaw || null,
    external_ref: externalRefRaw || null,
    ...(date.localTime ? { local_time: true as const } : {}),
  };
}

export type NormalizeResult = {
  rows: NormalizedStatementRow[];
  skipped: number;
  /**
   * The "amount's sign" strategy found no amount that states a direction, so
   * every row would be saved as money in. Do not import; ask which it is.
   */
  directionUnknown: boolean;
};

export function normalizeStatementRows(
  rows: string[][],
  mapping: ColumnMapping,
): NormalizeResult {
  const out: NormalizedStatementRow[] = [];
  let skipped = 0;
  let anySigned = false;
  for (const cells of rows) {
    const n = normalizeStatementRow(cells, mapping);
    if (n) {
      out.push(n);
      anySigned ||= !!parseAmount(cells[mapping.amount] ?? "")?.signed;
    } else skipped += 1;
  }
  return {
    rows: out,
    skipped,
    directionUnknown: mapping.directionStrategy === "sign" && out.length > 0 &&
      !anySigned,
  };
}

/** Best-guess column indexes from the header names, to pre-fill the mapping UI. -1 / null when nothing matches. */
export function guessMapping(headers: string[]): Partial<ColumnMapping> {
  const lower = headers.map((h) => h.toLowerCase().trim());
  const find = (...needles: string[]) =>
    lower.findIndex((l) => needles.some((n) => l.includes(n)));

  const date = find("date", "posted");
  const amount = lower.findIndex((l) =>
    /amount|value|debit\/credit/.test(l) && !/date|balance/.test(l)
  );
  const counterparty = find(
    "description",
    "narrative",
    "details",
    "payee",
    "counterparty",
    "reference text",
    "particulars",
  );
  const externalRef = lower.findIndex((l, i) =>
    i !== date && i !== counterparty && /reference|\bref\b|\bid\b/.test(l)
  );
  const directionColumn = find("type", "direction", "dr/cr", "debit/credit");
  const side = (pattern: RegExp, other: RegExp) =>
    lower.findIndex((l) =>
      pattern.test(l) && !other.test(l) && !/date|balance/.test(l)
    );
  const debit = /\bdebit\b|withdraw|money out|paid out/;
  const credit = /\bcredit\b|deposit|money in|paid in/;
  const debitColumn = side(debit, credit);
  const creditColumn = side(credit, debit);
  const twoColumns = debitColumn >= 0 && creditColumn >= 0;

  return {
    date: date >= 0 ? date : 0,
    amount: amount >= 0 ? amount : twoColumns ? debitColumn : 0,
    counterparty: counterparty >= 0 ? counterparty : null,
    externalRef: externalRef >= 0 ? externalRef : null,
    directionColumn: directionColumn >= 0 ? directionColumn : null,
    debitColumn: debitColumn >= 0 ? debitColumn : null,
    creditColumn: creditColumn >= 0 ? creditColumn : null,
    directionStrategy: twoColumns
      ? "debit_credit"
      : directionColumn >= 0
      ? "column"
      : "sign",
    dateOrder: "dmy",
  };
}

// ===========================================================================
// Plain-text body -> [Date, Description, Amount] rows
// (equivalent to web/lib/pdf-statement.ts linesToRows, minus the pdf.js
// positioned-item reconstruction - an email body is already line-broken)
// ===========================================================================

const DATE_RE = /\b(\d{4}-\d{2}-\d{2}|\d{1,2}[/.]\d{1,2}[/.]\d{2,4})\b/;
// A money amount: optional sign / paren, grouped thousands, 2-decimal tail.
const AMOUNT_RE =
  /[-+(]?\d{1,3}(?:[ ,.]?\d{3})*(?:[.,]\d{2})\)?[-+]?(?:\s?(?:DR|CR)\b)?/gi;

export type StatementRows = {
  headers: string[];
  rows: string[][];
};

/**
 * Keep only lines carrying BOTH a date and at least one money amount, and
 * split each into [Date, Description, Amount]. A second trailing amount
 * (a running balance) is dropped. Feed the result to normalizeStatementRows
 * with { date: 0, amount: 2, directionStrategy: "sign", dateOrder: "dmy" }.
 */
export function linesToRows(text: string): StatementRows {
  const rows: string[][] = [];
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;

    const dateMatch = line.match(DATE_RE);
    if (!dateMatch) continue;

    const amounts = line.match(AMOUNT_RE);
    if (!amounts || amounts.length === 0) continue;

    const date = dateMatch[0];
    const amount = amounts[0].trim();

    // Description = everything between the date and the first amount.
    const afterDate = line.slice(
      (dateMatch.index ?? 0) + date.length,
    );
    const amtIdx = afterDate.indexOf(amounts[0]);
    const description = (amtIdx >= 0 ? afterDate.slice(0, amtIdx) : afterDate)
      .replace(/[\s|,:;-]+$/, "")
      .replace(/^[\s|,:;-]+/, "")
      .trim();

    rows.push([date, description, amount]);
  }
  return { headers: ["Date", "Description", "Amount"], rows };
}

export const EMAIL_BODY_MAPPING: ColumnMapping = {
  date: 0,
  amount: 2,
  counterparty: 1,
  externalRef: null,
  directionStrategy: "sign",
  directionColumn: null,
  dateOrder: "dmy",
};

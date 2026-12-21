import {
  lenderPeriodLabel,
  parseLenderCreateResult,
  parseLenderDocumentResponse,
  parseLenderSummariesResponse,
  safePdfFilename,
} from "../parse";

const row = { id: "ls1", months: 6, periodStart: "2026-06-01", periodEnd: "2026-11-30", createdAt: "2026-12-18T09:00:00Z" };

describe("parseLenderSummariesResponse", () => {
  it("keeps well-formed rows and drops malformed ones", () => {
    expect(parseLenderSummariesResponse(200, { ok: true, summaries: [row, { ...row, id: "" }, { ...row, periodEnd: "Nov" }] }))
      .toEqual({ ok: true, summaries: [row] });
  });

  it("maps the flag-off 404 to unavailable", () => {
    expect(parseLenderSummariesResponse(404, { ok: false, error: "unavailable" })).toMatchObject({ ok: false, reason: "unavailable" });
    expect(parseLenderSummariesResponse(200, { ok: true })).toMatchObject({ ok: false, reason: "error" });
  });
});

describe("parseLenderCreateResult", () => {
  it("reads a created or deduplicated summary", () => {
    expect(parseLenderCreateResult({ ok: true, result: { ok: true, id: "ls1", deduped: false } })).toEqual({ ok: true, value: { id: "ls1", deduped: false } });
    expect(parseLenderCreateResult({ ok: true, result: { ok: true, id: "ls1", deduped: true } })).toEqual({ ok: true, value: { id: "ls1", deduped: true } });
  });

  it("passes the server's refusal through (credits off, no transactions, viewer)", () => {
    expect(parseLenderCreateResult({ ok: true, result: { ok: false, kind: "credits", message: "This isn't available yet." } }))
      .toEqual({ ok: false, message: "This isn't available yet." });
    expect(parseLenderCreateResult({ ok: true, result: {} }).ok).toBe(false);
  });
});

describe("parseLenderDocumentResponse", () => {
  const download = { filename: "OneLedger-Lender-Summary-2026-06-01-to-2026-11-30.pdf", format: "pdf", contentType: "application/pdf", base64: "JVBERi0xLjQK" };

  it("accepts an inline PDF", () => {
    expect(parseLenderDocumentResponse(200, { ok: true, download })).toEqual({ ok: true, filename: download.filename, base64: download.base64 });
  });

  it("refuses anything that isn't valid base64 PDF", () => {
    expect(parseLenderDocumentResponse(200, { ok: true, download: { ...download, base64: "not base64!" } }).ok).toBe(false);
    expect(parseLenderDocumentResponse(200, { ok: true, download: { ...download, base64: "JVBERi0" } }).ok).toBe(false);
    expect(parseLenderDocumentResponse(200, { ok: true, download: { ...download, contentType: "text/html" } }).ok).toBe(false);
  });

  it("explains the {download: null, reason} answers", () => {
    expect(parseLenderDocumentResponse(200, { ok: true, download: null, reason: "unavailable" })).toEqual({ ok: false, message: "Lender summaries aren't available yet." });
    expect(parseLenderDocumentResponse(200, { ok: true, download: null, reason: "not_found" })).toEqual({ ok: false, message: "That summary couldn't be found." });
    expect(parseLenderDocumentResponse(200, { ok: true, download: null, reason: "failed" })).toEqual({ ok: false, message: "Couldn't prepare the PDF. Try again." });
  });
});

describe("safePdfFilename", () => {
  it("keeps a plain .pdf basename and strips folders and odd characters", () => {
    expect(safePdfFilename("OneLedger-Lender-Summary-2026-06-01-to-2026-11-30.pdf")).toBe("OneLedger-Lender-Summary-2026-06-01-to-2026-11-30.pdf");
    expect(safePdfFilename("../../etc/passwd")).toBe("passwd.pdf");
    expect(safePdfFilename("a b/c d?.PDF")).toBe("c-d-.pdf");
    expect(safePdfFilename("..")).toBe("OneLedger-Lender-Summary.pdf");
    expect(safePdfFilename(undefined)).toBe("OneLedger-Lender-Summary.pdf");
  });
});

describe("lenderPeriodLabel", () => {
  it("names the months covered from the stored dates", () => {
    expect(lenderPeriodLabel(row)).toBe("Jun 2026 – Nov 2026 · 6 months");
    expect(lenderPeriodLabel({ months: 12, periodStart: "2025-12-01", periodEnd: "2026-11-30" })).toBe("Dec 2025 – Nov 2026 · 12 months");
  });
});

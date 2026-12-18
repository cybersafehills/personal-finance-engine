import {
  assessmentPeriodLabel,
  FALLBACK_DISCLAIMER,
  parseAssessmentCreateResult,
  parseAssessmentsResponse,
} from "../parse";

const record = {
  id: "a1", createdAt: "2026-12-18T09:00:00Z", periodStart: "2026-11-19", periodEnd: "2026-12-18",
  headline: "Spending was lower than income.", observations: ["Income was RWF 400,000.", "Spending was RWF 250,000."],
  provider: "anthropic", model: "m",
};
const disclaimer = "Written by AI from the transactions recorded in this Space. It only repeats figures from your records and is not financial advice.";

describe("parseAssessmentsResponse", () => {
  it("reads the list and the server's disclaimer, dropping malformed rows", () => {
    const r = parseAssessmentsResponse(200, { ok: true, assessments: [record, { ...record, observations: [1] }], disclaimer });
    expect(r).toEqual({ ok: true, disclaimer, assessments: [{ id: "a1", createdAt: record.createdAt, periodStart: record.periodStart, periodEnd: record.periodEnd, headline: record.headline, observations: record.observations }] });
  });

  it("falls back to the same disclaimer wording when it is missing", () => {
    expect(parseAssessmentsResponse(200, { ok: true, assessments: [] })).toEqual({ ok: true, assessments: [], disclaimer: FALLBACK_DISCLAIMER });
    expect(FALLBACK_DISCLAIMER).toBe(disclaimer);
  });

  it("maps the flag-off 404 to unavailable", () => {
    expect(parseAssessmentsResponse(404, { ok: false, error: "unavailable" })).toMatchObject({ ok: false, reason: "unavailable" });
  });
});

describe("parseAssessmentCreateResult", () => {
  it("reads a delivered assessment", () => {
    const r = parseAssessmentCreateResult({ ok: true, result: { ok: true, duplicate: false, assessment: record }, disclaimer });
    expect(r).toMatchObject({ ok: true, value: { duplicate: false, disclaimer, assessment: { id: "a1", headline: record.headline } } });
  });

  it("passes refusals through, including the household one", () => {
    const message = "AI assessments aren't available for shared household Spaces yet.";
    expect(parseAssessmentCreateResult({ ok: true, result: { ok: false, message } })).toEqual({ ok: false, message });
    expect(parseAssessmentCreateResult({ ok: true, result: { ok: true, assessment: {} } }).ok).toBe(false);
  });
});

describe("assessmentPeriodLabel", () => {
  it("names the 30 days covered", () => {
    expect(assessmentPeriodLabel(record)).toBe("19 Nov – 18 Dec 2026");
    expect(assessmentPeriodLabel({ periodStart: "2026-12-10", periodEnd: "2027-01-08" })).toBe("10 Dec 2026 – 8 Jan 2027");
  });
});

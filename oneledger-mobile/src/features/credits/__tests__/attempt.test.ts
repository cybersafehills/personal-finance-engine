import type { BearerResponse } from "@/api/bearer";

import { NO_RESPONSE_MESSAGE, settleAttempt, tokenAfter } from "../attempt";

const parse = (body: Record<string, unknown>) => {
  const r = body.result as { ok: boolean; id?: string; message?: string };
  return r.ok ? { ok: true as const, value: r.id as string } : { ok: false as const, message: r.message as string };
};
const settle = (r: BearerResponse) => settleAttempt(r, parse, "The lender summary");
const mint = jest.fn(() => "new-token");

beforeEach(() => mint.mockClear());

describe("settleAttempt", () => {
  it("delivers the parsed value from a 200 envelope", () => {
    expect(settle({ kind: "response", status: 200, body: { ok: true, result: { ok: true, id: "ls1" } } })).toEqual({ ok: true, value: "ls1" });
  });

  it("treats a server refusal inside the envelope as a finished failure, with the server's words", () => {
    const r = settle({ kind: "response", status: 200, body: { ok: true, result: { ok: false, message: "This isn't available yet." } } });
    expect(r).toEqual({ ok: false, message: "This isn't available yet.", noResponse: false });
  });

  it("treats our own error envelopes (4xx, 5xx) as finished", () => {
    expect(settle({ kind: "response", status: 404, body: { ok: false, error: "unavailable", message: "Lender summaries aren't available right now." } }))
      .toEqual({ ok: false, message: "Lender summaries aren't available right now.", noResponse: false });
    expect(settle({ kind: "response", status: 500, body: { ok: false, error: "server_error" } }).ok).toBe(false);
    expect(settle({ kind: "response", status: 500, body: { ok: false, error: "server_error" } })).toMatchObject({ noResponse: false });
    expect(settle({ kind: "response", status: 401, body: null })).toMatchObject({ noResponse: false, message: "Please sign in again." });
  });

  it("explains a refusal without a message by its status, never as a retryable glitch", () => {
    expect(settle({ kind: "response", status: 403, body: { ok: false, error: "mfa_required" } }))
      .toEqual({ ok: false, message: "Finish two-step verification to see the lender summary.", noResponse: false });
    expect(settle({ kind: "response", status: 404, body: null })).toMatchObject({ message: "The lender summary isn't available yet." });
  });

  it("treats a network failure or timeout as no response", () => {
    expect(settle({ kind: "network" })).toEqual({ ok: false, message: NO_RESPONSE_MESSAGE, noResponse: true });
  });

  it("treats a gateway page with no OneLedger envelope as no response (the server may still deliver)", () => {
    expect(settle({ kind: "response", status: 504, body: null })).toMatchObject({ noResponse: true });
    expect(settle({ kind: "response", status: 502, body: "<html>" })).toMatchObject({ noResponse: true });
  });

  it("treats a request that never ran, or ran in another Space, as finished", () => {
    for (const kind of ["no_session", "unconfigured", "space_unsupported"] as const) {
      expect(settle({ kind })).toMatchObject({ ok: false, noResponse: false });
    }
  });
});

describe("tokenAfter", () => {
  it("keeps the token only after a no-response failure", () => {
    expect(tokenAfter({ ok: false, message: "x", noResponse: true }, "t1", mint)).toBe("t1");
    expect(mint).not.toHaveBeenCalled();
  });

  it("mints a new token after any finished answer, success or refusal", () => {
    expect(tokenAfter({ ok: true, value: 1 }, "t1", mint)).toBe("new-token");
    expect(tokenAfter({ ok: false, message: "Needs 15 credits.", noResponse: false }, "t1", mint)).toBe("new-token");
    expect(mint).toHaveBeenCalledTimes(2);
  });
});

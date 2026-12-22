import { parseDeletionResponse, parseExportResponse } from "@/features/account/api";

jest.mock("@/api/bearer", () => ({ bearerGet: jest.fn(), bearerPost: jest.fn() }));

const reply = (status: number, body: unknown) => ({ kind: "response" as const, status, body });

describe("account responses", () => {
  it("reads the deletion state", () => {
    expect(parseDeletionResponse(reply(200, { ok: true, enabled: true, request: null }))).toEqual({ ok: true, state: { enabled: true, scheduledFor: null } });
    expect(parseDeletionResponse(reply(200, { ok: true, enabled: true, request: { status: "cancelled", scheduledFor: "2026-12-29T00:00:00Z" } }))).toEqual({ ok: true, state: { enabled: true, scheduledFor: null } });
    expect(parseDeletionResponse(reply(200, { ok: true, enabled: false, request: { status: "scheduled", scheduledFor: "2026-12-29T00:00:00Z" } }))).toEqual({ ok: true, state: { enabled: false, scheduledFor: "2026-12-29T00:00:00Z" } });
  });

  it("never reads an odd reply as nothing scheduled", () => {
    for (const body of [null, {}, { ok: true, enabled: true }, { ok: true, enabled: true, request: {} }, { ok: true, enabled: true, request: { status: "scheduled" } }]) {
      expect(parseDeletionResponse(reply(200, body)).ok).toBe(false);
    }
  });

  it("maps failures to something the screen can act on", () => {
    expect(parseDeletionResponse(reply(404, null))).toMatchObject({ ok: false, reason: "not_ready" });
    expect(parseDeletionResponse(reply(403, { error: "mfa_required" }))).toMatchObject({ reason: "mfa_required" });
    // The two refusals the database can give, in its own words.
    const owner = parseDeletionResponse(reply(409, { error: "shared_space_owner", message: "Transfer ownership or remove the other members of your shared Spaces before deleting your account" }));
    expect(owner).toMatchObject({ reason: "rejected", blocker: "only_owner", message: expect.stringMatching(/only owner[^]*Make another member an owner, or remove the other members/) });
    const sharing = parseDeletionResponse(reply(409, { error: "shared_space_owner", message: "Stop sharing your accounts with your shared Spaces before deleting your account" }));
    expect(sharing).toMatchObject({ reason: "rejected", blocker: "sharing", message: expect.stringMatching(/Open Account sharing/) });
    expect(parseDeletionResponse(reply(500, { error: "server_error" }))).toMatchObject({ reason: "network" });
    expect(parseDeletionResponse({ kind: "network" })).toMatchObject({ reason: "network" });
  });

  it("accepts only a safe export file name", () => {
    expect(parseExportResponse(reply(200, { ok: true, filename: "oneledger-data-export-2026-11-29.json", data: { a: 1 } }))).toMatchObject({ ok: true, json: '{\n  "a": 1\n}' });
    expect(parseExportResponse(reply(200, { ok: true, filename: "../x.json", data: {} })).ok).toBe(false);
  });
});

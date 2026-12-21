import { bearerGet, bearerPost } from "@/api/bearer";
import { createKeyTracker } from "@/features/pay/key";
import { pushTarget } from "@/features/push/push-routing";
import { MORE_GROUPS, parseMoreFlags, visibleGroups } from "@/features/more/groups";

import { createSupportRequest, failureOf, loadSupportRequests, parseDetail, parseSummary, sendSupportMessage } from "../api";
import { cleanText, describeContext, draftFingerprint, draftProblem, statusLabel } from "../model";

jest.mock("@/lib/config", () => ({ config: { apiBaseUrl: "https://oneledger.test" } }));
jest.mock("@/api/bearer", () => ({ bearerGet: jest.fn(), bearerPost: jest.fn() }));

const draft = { category: "other" as const, subject: "Hello there", body: "A real question" };
const id = "2ca552e2-7282-4ec2-a8bc-7ff5660bb0f6";

describe("draft validation", () => {
  it("names the first problem in plain words", () => {
    expect(draftProblem({ ...draft, category: null })).toMatch(/what this is about/);
    expect(draftProblem({ ...draft, subject: "ab" })).toMatch(/subject/);
    expect(draftProblem({ ...draft, body: "no" })).toMatch(/message/);
    expect(draftProblem(draft)).toBeNull();
  });
  it("trims, bounds and refuses control characters", () => {
    expect(cleanText("  hi there ", 3, 20)).toBe("hi there");
    expect(cleanText("bad\u0007", 1, 20)).toBeNull();
    expect(cleanText("x".repeat(21), 1, 20)).toBeNull();
  });
  it("shows the person exactly what would be attached", () => {
    expect(describeContext({ platform: "ios", app_version: "1.4.0", screen: "Help & support" })).toBe("iPhone · app version 1.4.0 · screen: Help & support");
  });
});

describe("retry keys", () => {
  it("keeps the key for the same draft and changes it when the draft changes", () => {
    let n = 0;
    const keys = createKeyTracker(() => `key-${++n}`);
    const a = keys.keyFor(draftFingerprint(draft, false));
    expect(keys.keyFor(draftFingerprint(draft, false))).toBe(a);
    expect(keys.keyFor(draftFingerprint({ ...draft, body: "An edited question" }, false))).not.toBe(a);
    expect(keys.keyFor(draftFingerprint({ ...draft, body: "An edited question" }, true))).not.toBe(a);
  });
});

describe("parsing", () => {
  it("drops malformed rows and keeps only customer-visible fields", () => {
    expect(parseSummary({ subject: "x" })).toBeNull();
    const s = parseSummary({ id, ref: "T-00001", subject: "Hi", category: "other", status: "waiting_for_you", updated_at: "2027-03-01T10:00:00Z", has_unread_reply: true, needs_your_reply: true, latest: { author: "staff", preview: "Hello" }, internal_note: "secret" });
    expect(s).toMatchObject({ hasUnreadReply: true, needsYourReply: true, latest: { author: "staff" } });
    expect(JSON.stringify(s)).not.toContain("secret");
    const d = parseDetail({ id, subject: "Hi", messages: [{ id: "m1", author: "staff", kind: "resolution", body: "Done", created_at: "x" }, { nope: true }], can_reopen: true });
    expect(d?.messages).toHaveLength(1);
    expect(d?.canReopen).toBe(true);
  });
  it("shows escalated as a plain status, never an internal one", () => {
    expect(statusLabel("waiting_for_you")).toBe("Waiting for you");
    expect(statusLabel("escalated")).toBe("Open");
  });
});

describe("failures", () => {
  beforeEach(() => jest.clearAllMocks());
  it("keeps the draft retryable when offline", () => {
    expect(failureOf({ kind: "network" })).toMatchObject({ retryable: true, offline: true });
  });
  it("uses the server's words for a 4xx but never raw 5xx text", () => {
    expect(failureOf({ kind: "response", status: 429, body: { message: "Please wait." } })).toMatchObject({ message: "Please wait.", retryable: false });
    expect(failureOf({ kind: "response", status: 500, body: { message: 'relation "x" does not exist' } }).message).not.toContain("relation");
  });
  it("sends the token, trimmed text and only chosen context", async () => {
    (bearerPost as jest.Mock).mockResolvedValue({ kind: "response", status: 200, body: { ok: true, request: { id } } });
    const res = await createSupportRequest({ ...draft, body: "  A real question  " }, "tok", null);
    expect(res).toEqual({ ok: true, value: { id } });
    expect(bearerPost).toHaveBeenCalledWith("/api/mobile/support", { clientToken: "tok", category: "other", subject: "Hello there", body: "A real question", context: null });
  });
  it("reports a dropped connection on send without losing the draft decision", async () => {
    (bearerPost as jest.Mock).mockResolvedValue({ kind: "network" });
    expect(await sendSupportMessage(id, "reply", "tok", "hi")).toMatchObject({ ok: false, retryable: true, offline: true });
  });
  it("treats an unavailable feature as unavailable, not as an empty list", async () => {
    (bearerGet as jest.Mock).mockResolvedValue({ kind: "response", status: 404, body: { ok: false } });
    expect(await loadSupportRequests()).toMatchObject({ ok: false });
  });
});

describe("navigation", () => {
  it("opens the request a support notification is about, and falls back safely", () => {
    expect(pushTarget({ resourceType: "support_request", resourceId: id })).toEqual({ pathname: "/support/[id]", params: { id } });
    expect(pushTarget({ resourceType: "support_request", resourceId: "../../x" })).toEqual({ pathname: "/support" });
  });
  it("shows Help & support in More only when the server says it is on", () => {
    const labels = (flags: Parameters<typeof visibleGroups>[0]) => visibleGroups(flags).flatMap((g) => g.links.map((l) => l.label));
    expect(MORE_GROUPS.flatMap((g) => g.links).some((l) => l.route === "/support")).toBe(true);
    expect(labels(null)).not.toContain("Help & support");
    expect(labels({ support: false })).not.toContain("Help & support");
    expect(labels({ support: true })).toContain("Help & support");
    expect(parseMoreFlags(200, { ok: true, config: { support: true } })).toEqual({ support: true });
  });
});

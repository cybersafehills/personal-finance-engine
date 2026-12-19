import { buildGrowthEvent, setGrowthSink, trackGrowth } from "../analytics";
import { mergeFirstTouch, parseHandoff } from "../attribution";
import { draftStep, emptyDraft, parseDraft, reconcileWithAccount, updateDraft } from "../draft";
import { FLOW_VERSION, INTENT_OPTIONS, STEPS, canLeave, dbIntent, nextStep, optionsFor, previousStep, resumeStep, sanitizeAnswers, visibleSteps } from "../flow";
import { setLocale } from "@/i18n";

import { recommendPlan, resolveSelection } from "../recommendation";

jest.mock("@/lib/device-store", () => ({ deviceStore: { get: jest.fn(), set: jest.fn(), remove: jest.fn() } }));

const NOW = 1_800_000_000_000;
const out = { signedIn: false };
const inn = { signedIn: true };

describe("flow", () => {
  it("has the twelve canonical stages with stable unique ids", () => {
    expect(STEPS).toHaveLength(12);
    expect(new Set(STEPS.map((s) => s.id)).size).toBe(12);
  });
  it("skips account and verification for a signed-in person", () => {
    expect(visibleSteps({}, out).map((s) => s.id)).toContain("account");
    expect(visibleSteps({}, inn).map((s) => s.id)).not.toContain("account");
    expect(visibleSteps({}, out).map((s) => s.id)).not.toContain("preferences");
    expect(nextStep("summary", {}, out)).toBe("account");
    expect(nextStep("summary", {}, inn)).toBe("preferences");
    expect(previousStep("preview", {}, inn)).toBe("providers");
    expect(nextStep("verify", {}, out)).toBeNull();
  });
  it("requires an intent and offers household-only options only to households", () => {
    const intent = STEPS.find((s) => s.id === "intent")!;
    expect(canLeave(intent, {})).toBe(false);
    expect(canLeave(intent, { intent: "business" })).toBe(true);
    const challenges = STEPS.find((s) => s.id === "challenges")!;
    expect(optionsFor(challenges, "household").map((o) => o.id)).toContain("shared_finances");
    expect(optionsFor(challenges, "business").map((o) => o.id)).not.toContain("shared_finances");
  });
  it("maps all six intents onto the three the database accepts", () => {
    expect(INTENT_OPTIONS.map((o) => dbIntent(o.id)).sort()).toEqual(["business", "household", "personal", "personal", "personal", "personal"]);
  });
  it("resumes safely when the saved step is gone or a required answer is missing", () => {
    expect(resumeStep("removed_step", {}, out)).toBe("intent");
    expect(resumeStep("goals", {}, out)).toBe("intent");
    expect(resumeStep("goals", { intent: "household" }, out)).toBe("goals");
    expect(resumeStep(undefined, { intent: "household" }, out)).toBe("welcome");
  });
  it("sanitizes unknown vocabulary", () => {
    expect(sanitizeAnswers({ intent: "x", goals: ["save_more", "<script>", 4], providers: ["mtn_momo", "mtn_momo"], extra: 1 })).toEqual({ goals: ["save_more"], providers: ["mtn_momo"] });
    expect(sanitizeAnswers(null)).toEqual({});
  });
});

describe("recommendation", () => {
  it("follows the approved mapping", () => {
    expect(recommendPlan({ intent: "personal_finances" }).plan).toBe("personal");
    expect(recommendPlan({ intent: "understand_spending", goals: ["understand_patterns"] }).plan).toBe("personal");
    // VIP is retired: sharing needs now point to Business, and everything else to Personal.
    expect(recommendPlan({ intent: "household" }).plan).toBe("business");
    expect(recommendPlan({ intent: "personal_finances", challenges: ["shared_finances"] }).plan).toBe("business");
    expect(recommendPlan({ intent: "multiple_wallets" }).plan).toBe("personal");
    expect(recommendPlan({ intent: "build_habits", goals: ["prepare_future"] }).plan).toBe("personal");
    expect(recommendPlan({ intent: "business" }).plan).toBe("business");
  });
  it("never recommends retired VIP", () => {
    const intents = ["personal_finances", "understand_spending", "household", "multiple_wallets", "build_habits", "business"] as const;
    for (const intent of intents) {
      expect(recommendPlan({ intent }).plan).not.toBe("vip");
      expect(recommendPlan({ intent, goals: ["prepare_future"], challenges: ["shared_finances"] }).plan).not.toBe("vip");
    }
  });
  it("never replaces an explicit or marketing choice, and says what it would suggest", () => {
    const r = resolveSelection({ explicit: { plan: "personal", interval: "monthly" }, marketing: { plan: "business", interval: "monthly" }, answers: { intent: "household" } });
    expect(r).toMatchObject({ plan: "personal", interval: "monthly", source: "explicit" });
    expect(r.alternative?.plan).toBe("business");
    const m = resolveSelection({ explicit: null, marketing: { plan: "business", interval: "monthly" }, answers: { intent: "personal_finances" } });
    expect(m).toMatchObject({ plan: "business", interval: "monthly", source: "marketing" });
    expect(m.alternative?.plan).toBe("personal");
  });
  it("reads a stored VIP choice as Personal at the same interval where Personal sells it, and a weekly choice as monthly", () => {
    const v = resolveSelection({ explicit: { plan: "vip", interval: "yearly" }, marketing: null, answers: { intent: "personal_finances" } });
    expect(v).toMatchObject({ plan: "personal", interval: "yearly", source: "explicit", alternative: null });
    const mv = resolveSelection({ explicit: null, marketing: { plan: "vip", interval: "weekly" }, answers: { intent: "household" } });
    expect(mv).toMatchObject({ plan: "personal", interval: "monthly", source: "marketing" });
    expect(mv.alternative?.plan).toBe("business");
    expect(resolveSelection({ explicit: { plan: "personal", interval: "weekly" }, marketing: null, answers: {} }).interval).toBe("monthly");
  });
  it("keeps a yearly choice on a plan for sale", () => {
    expect(resolveSelection({ explicit: { plan: "personal", interval: "yearly" }, marketing: null, answers: {} }).interval).toBe("yearly");
    expect(resolveSelection({ explicit: null, marketing: { plan: "business", interval: "yearly" }, answers: {} })).toMatchObject({ plan: "business", interval: "yearly", source: "marketing" });
  });
  it("defaults to monthly and never offers weekly Business", () => {
    expect(resolveSelection({ explicit: null, marketing: null, answers: { intent: "business" } })).toMatchObject({ plan: "business", interval: "monthly", source: "recommended" });
    expect(resolveSelection({ explicit: { plan: "business", interval: "weekly" }, marketing: null, answers: {} }).interval).toBe("monthly");
  });
});

describe("attribution", () => {
  it("validates plan and interval against the catalogue", () => {
    expect(parseHandoff("https://x/signup?plan=personal&interval=weekly").selection).toEqual({ plan: "personal", interval: "weekly" });
    expect(parseHandoff("plan=business&interval=weekly").selection).toEqual({ plan: "business", interval: "monthly" });
    expect(parseHandoff("plan=gold&interval=weekly").selection).toBeNull();
    expect(parseHandoff("plan=vip&interval=daily").selection).toEqual({ plan: "vip", interval: "monthly" });
    expect(parseHandoff("price=1&plan=vip").selection).toEqual({ plan: "vip", interval: "monthly" });
  });
  it("keeps only safe campaign tokens, first touch wins", () => {
    const h = parseHandoff("utm_source=ig&utm_medium=<b>&utm_campaign=launch-1&ref=a b", "pricing");
    expect(h.attribution).toEqual({ source: "ig", campaign: "launch-1", entry: "pricing" });
    expect(mergeFirstTouch({ source: "ig" }, { source: "tw", medium: "social" })).toEqual({ source: "ig", medium: "social" });
  });
});

describe("draft", () => {
  it("round-trips, resumes, and keeps the first marketing touch", () => {
    let d = updateDraft(emptyDraft(NOW), { step: "goals", answers: { intent: "household" }, attribution: { source: "ig" } }, NOW);
    d = updateDraft(d, { attribution: { source: "tw" }, answers: { goals: ["save_more"] } }, NOW + 1);
    const back = parseDraft(JSON.stringify(d), NOW + 2)!;
    expect(back.attribution.source).toBe("ig");
    expect(draftStep(back, false)).toBe("goals");
  });
  it("rejects corrupt, oversized, expired and future drafts", () => {
    expect(parseDraft("{nope", NOW)).toBeNull();
    expect(parseDraft(null, NOW)).toBeNull();
    expect(parseDraft("x".repeat(5000), NOW)).toBeNull();
    expect(parseDraft(JSON.stringify({ ...emptyDraft(NOW - 40 * 86400000) }), NOW)).toBeNull();
    expect(parseDraft(JSON.stringify({ ...emptyDraft(NOW + 10 * 3600000) }), NOW)).toBeNull();
  });
  it("after a flow-version change keeps understood answers and recomputes the step", () => {
    const old = JSON.stringify({ ...emptyDraft(NOW), v: FLOW_VERSION - 1, step: "goals", answers: { intent: "business", goals: ["gone_id"] } });
    const d = parseDraft(old, NOW)!;
    expect(d.answers).toEqual({ intent: "business" });
    expect(d.step).toBeUndefined();
  });
  it("prunes answers a changed intent no longer offers", () => {
    const d = updateDraft(emptyDraft(NOW), { answers: { intent: "household", challenges: ["shared_finances"] } }, NOW);
    expect(updateDraft(d, { answers: { intent: "business" } }, NOW).answers.challenges).toBeUndefined();
  });
  it("discards local answers for an existing user and applies them for a new one", () => {
    const d = emptyDraft(NOW);
    expect(reconcileWithAccount(d, { setupCompleted: true })).toBe("discard");
    expect(reconcileWithAccount(d, { setupCompleted: false })).toBe("apply");
    expect(reconcileWithAccount(d, null)).toBe("keep");
    expect(reconcileWithAccount(null, { setupCompleted: false })).toBe("keep");
  });
  it("never stores secrets: only known keys survive", () => {
    const raw = JSON.stringify({ ...emptyDraft(NOW), password: "hunter2", token: "t", answers: { intent: "household", password: "x" } });
    expect(JSON.stringify(parseDraft(raw, NOW))).not.toMatch(/hunter2|token/);
  });
});

describe("analytics", () => {
  it("accepts only listed events and drops unknown or malformed props", () => {
    expect(buildGrowthEvent("bought_it", {}, "1")).toBeNull();
    const e = buildGrowthEvent("paywall_viewed", { plan: "vip", interval: "weekly", email: "a@b.c", amount: "1000", step: "Bad Step!" }, "1")!;
    expect(e.props).toEqual({ plan: "vip", interval: "weekly" });
  });
  it("sends an event id once and never throws", () => {
    const sink = jest.fn();
    setGrowthSink(sink);
    trackGrowth("onboarding_started", {}, "a");
    trackGrowth("onboarding_started", {}, "a");
    expect(sink).toHaveBeenCalledTimes(1);
    setGrowthSink(() => { throw new Error("boom"); });
    expect(() => trackGrowth("onboarding_started", {}, "b")).not.toThrow();
    setGrowthSink(null);
  });
});

test("gives the plan reason in the chosen language", () => {
  setLocale("fr", { persist: false });
  expect(recommendPlan({ intent: "household" }).reason).toBe("Business permet de partager un Espace avec jusqu'à 3 personnes, vous compris, avec des rôles.");
  expect(resolveSelection({ explicit: { plan: "business", interval: "monthly" }, marketing: null, answers: { intent: "personal_finances" } }).reason).toBe("Vous avez choisi Business.");
});

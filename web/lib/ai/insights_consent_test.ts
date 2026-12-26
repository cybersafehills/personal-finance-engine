import { assertEquals } from "jsr:@std/assert@1";
import {
  AI_INSIGHTS_CONSENT_KEY,
  aiInsightsAllowedFor,
  aiInsightsIncluded,
  aiInsightsSave,
  allowAiInsights,
} from "./insights-consent.ts";

const at = "2026-12-24T10:00:00Z";
const yes = { [AI_INSIGHTS_CONSENT_KEY]: { provider: "anthropic", at } };

Deno.test("no recorded yes means nothing is sent", () => {
  for (
    const consent of [
      undefined,
      null,
      true,
      at,
      {},
      { at },
      { provider: "anthropic" },
      { provider: "anthropic", at: "yes" },
    ]
  ) {
    assertEquals(
      allowAiInsights("anthropic", { [AI_INSIGHTS_CONSENT_KEY]: consent }),
      null,
    );
  }
  assertEquals(allowAiInsights("anthropic", null), null);
  assertEquals(allowAiInsights("anthropic", yes) !== null, true);
});

Deno.test("a yes to one company does not cover another", () => {
  assertEquals(allowAiInsights("openai", yes), null);
});

Deno.test("a failed lookup counts as no", async () => {
  assertEquals(
    await aiInsightsAllowedFor(
      "anthropic",
      () => Promise.reject(new Error("down")),
    ),
    null,
  );
  assertEquals(
    await aiInsightsAllowedFor("anthropic", () => Promise.resolve(yes)) !==
      null,
    true,
  );
});

Deno.test("turning it on needs a yes to the company in use", () => {
  assertEquals(aiInsightsSave(false, "anthropic", "anthropic", yes), "off");
  assertEquals(aiInsightsSave(true, undefined, "anthropic", null), "refused");
  assertEquals(aiInsightsSave(true, "openai", "anthropic", null), "refused");
  assertEquals(aiInsightsSave(true, "anthropic", "anthropic", null), "record");
  assertEquals(aiInsightsSave(true, undefined, "anthropic", yes), "allowed");
  assertEquals(aiInsightsSave(true, undefined, "openai", yes), "refused");
});

Deno.test("only Personal Plus has AI Insights once the four plans apply", () => {
  for (const plan of ["free", "personal_plus", "business"]) {
    assertEquals(aiInsightsIncluded({ plan, fourPlanEnabled: true }), false);
  }
  assertEquals(aiInsightsIncluded({ plan: "household", fourPlanEnabled: true }), true);
  assertEquals(aiInsightsIncluded({ plan: "free", fourPlanEnabled: false }), true);
});

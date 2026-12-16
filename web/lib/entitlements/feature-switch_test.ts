import { assertEquals } from "jsr:@std/assert@1";
import { isFeatureGatingEnabled } from "./feature-switch.ts";

Deno.test("feature gating is off unless exactly 'true' - ENTITLEMENTS_ENABLED does not turn it on", () => {
  assertEquals(isFeatureGatingEnabled("w1", {}), false);
  assertEquals(isFeatureGatingEnabled("w1", { ENTITLEMENTS_ENABLED: "true" }), false);
  assertEquals(isFeatureGatingEnabled("w1", { FEATURE_GATING_ENABLED: "TRUE" }), false);
  assertEquals(isFeatureGatingEnabled("w1", { FEATURE_GATING_ENABLED: "1" }), false);
});

Deno.test("on for everyone with no allowlist, and only for listed workspaces with one", () => {
  assertEquals(isFeatureGatingEnabled("w1", { FEATURE_GATING_ENABLED: "true" }), true);
  assertEquals(isFeatureGatingEnabled(null, { FEATURE_GATING_ENABLED: "true" }), true);
  const env = { FEATURE_GATING_ENABLED: "true", FEATURE_GATING_ALLOWLIST: " w1 , w2 " };
  assertEquals(isFeatureGatingEnabled("w2", env), true);
  assertEquals(isFeatureGatingEnabled("w3", env), false);
  assertEquals(isFeatureGatingEnabled(null, env), false);
});

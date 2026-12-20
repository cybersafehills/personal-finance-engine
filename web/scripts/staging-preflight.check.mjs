import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import test from "node:test";
import { createHash } from "node:crypto";
import { validateStagingDeployment } from "./staging-preflight.mjs";

const ref = "aaaaaaaaaaaaaaaaaaaa";
const database = "https://" + ref + ".supabase.co";
const key = (role, project = ref) => "fixture." + Buffer.from(JSON.stringify({ role, ref: project })).toString("base64url") + ".fixture";
const config = {
  ONELEDGER_DEPLOYMENT_ENV: "staging",
  ONELEDGER_STAGING_VERCEL_PROJECT_ID: "prj_syntheticfixture",
  VERCEL_PROJECT_ID: "prj_syntheticfixture",
  ONELEDGER_STAGING_PROJECT_REF: ref,
  ONELEDGER_STAGING_API_ORIGIN: "https://qa.example.test",
  SITE_URL: "https://qa.example.test",
  SUPABASE_URL: database,
  NEXT_PUBLIC_SUPABASE_URL: database,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: key("anon"),
  SUPABASE_SERVICE_ROLE_KEY: key("service_role"),
  MOBILE_API_ENABLED: "true",
};
test("isolated staging needs affirmative target selection", () => {
  assert.doesNotThrow(() => validateStagingDeployment(config));
  assert.throws(() => validateStagingDeployment({ ...config, VERCEL_PROJECT_ID: "prj_wrong" }), /approved Vercel/);
  assert.throws(() => validateStagingDeployment({ ...config,
    VERCEL_PROJECT_ID: "prj_Bu4VkEft2EJvgxxnYfnkkp6AMCsw",
    ONELEDGER_STAGING_VERCEL_PROJECT_ID: "prj_Bu4VkEft2EJvgxxnYfnkkp6AMCsw",
  }), /approved Vercel/);
  assert.throws(() => validateStagingDeployment({ ...config, ONELEDGER_DEPLOYMENT_ENV: "" }), /approved/);
  assert.throws(() => validateStagingDeployment({ ...config, ONELEDGER_STAGING_PROJECT_REF: "zttxsaiywkfrbdxgzbjd" }), /non-production/);
});
test("prebuilt staging requires a matching local Vercel link when system environment is unavailable", () => {
  const local = { ...config, VERCEL_PROJECT_ID: undefined };
  assert.doesNotThrow(() => validateStagingDeployment(local, "prj_syntheticfixture"));
  assert.throws(() => validateStagingDeployment(local), /approved Vercel/);
  assert.throws(() => validateStagingDeployment(local, "prj_wrong"), /approved Vercel/);
  assert.throws(() => validateStagingDeployment(config, "prj_wrong"), /approved Vercel/);
});
test("host and credentials must match the intended staging project", () => {
  assert.throws(() => validateStagingDeployment({ ...config, SITE_URL: "https://api.oneledger.me" }), /SITE_URL/);
  assert.throws(() => validateStagingDeployment({ ...config, SUPABASE_URL: "https://www.oneledger.me" }), /staging database/);
  assert.throws(() => validateStagingDeployment({ ...config, SUPABASE_SERVICE_ROLE_KEY: key("service_role", "anotherref") }), /verified/);
  assert.throws(() => validateStagingDeployment({ ...config, NEXT_PUBLIC_SUPABASE_ANON_KEY: key("service_role") }), /verified/);
});
test("public secrets, live credentials and payment flags are refused", () => {
  assert.throws(() => validateStagingDeployment({ ...config, NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY: "fixture" }), /public namespace/);
  assert.throws(() => validateStagingDeployment({ ...config, RESEND_API_KEY: "fixture" }), /outbound/);
  assert.throws(() => validateStagingDeployment({ ...config, PAYMENT_NETWORKS_ENABLED: "true" }), /outbound/);
});
test("opaque staging credentials require the reviewed fingerprints and correct key types", () => {
  const publicKey = "sb_publishable_test-fixture";
  const serverKey = "sb_secret_test-fixture";
  const digest = value => createHash("sha256").update(value).digest("hex");
  const opaque = { ...config, NEXT_PUBLIC_SUPABASE_ANON_KEY: publicKey, SUPABASE_SERVICE_ROLE_KEY: serverKey };
  assert.throws(() => validateStagingDeployment(opaque), /verified/);
  const verified = { ...opaque, ONELEDGER_STAGING_PUBLIC_KEY_SHA256: digest(publicKey), ONELEDGER_STAGING_SERVER_KEY_SHA256: digest(serverKey) };
  assert.doesNotThrow(() => validateStagingDeployment(verified));
  assert.throws(() => validateStagingDeployment({ ...verified, NEXT_PUBLIC_SUPABASE_ANON_KEY: serverKey }), /verified/);
});

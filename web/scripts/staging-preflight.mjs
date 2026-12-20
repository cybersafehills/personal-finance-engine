import { Buffer } from "node:buffer";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const productionProjects = new Set(["prj_Bu4VkEft2EJvgxxnYfnkkp6AMCsw", "prj_Iv2Hcif8pMsa4LwEKSKdbJ21lu7c", "prj_yOBEuu1MyuSlV1SBbgymr3GDWB0i"]);
const productionDatabase = "zttxsaiywkfrbdxgzbjd";
const productionHosts = new Set(["oneledger.me", "www.oneledger.me", "app.oneledger.me", "api.oneledger.me", "platform.oneledger.me"]);
const outboundSecrets = [
  "RESEND_API_KEY", "REPORT_CRON_SECRET", "NOTIFICATION_CRON_SECRET",
  "TWILIO_AUTH_TOKEN", "TWILIO_API_KEY_SECRET", "STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET",
  "WHATSAPP_ACCESS_TOKEN", "WHATSAPP_WEBHOOK_SECRET",
];
const liveFlags = [
  "PAY_SERVICES_ENABLED", "USSD_DIRECTORY_ENABLED", "PAYMENT_NETWORKS_ENABLED",
  "ASSISTED_PAY_ENABLED", "PAYMENT_REQUESTS_ENABLED", "SCAN_TO_PAY_ENABLED", "PAY_SPLITS_ENABLED",
  "SMS_RECONCILIATION_ENABLED", "EMAIL_STATEMENT_INGEST_ENABLED", "REPORT_EMAIL_DELIVERY_ENABLED",
  "INTEGRATIONS_ENABLED", "INTEGRATIONS_SYNC_ENABLED", "ACCOUNT_DELETION_EXECUTE_ENABLED",
];

function origin(value, label) {
  let url;
  try { url = new URL(value); } catch { throw new Error(label + " must be an HTTPS origin"); }
  if (url.protocol !== "https:" || url.username || url.password || url.port ||
      url.pathname !== "/" || url.search || url.hash) throw new Error(label + " must be an HTTPS origin");
  return url;
}

function keyMatches(key, role, ref, expectedFingerprint) {
  const prefix = role === "anon" ? "sb_publishable_" : "sb_secret_";
  if (key?.startsWith(prefix)) {
    return createHash("sha256").update(key).digest("hex") === expectedFingerprint;
  }
  try {
    const pieces = key.split(".");
    if (pieces.length !== 3) return false;
    const payload = JSON.parse(Buffer.from(pieces[1], "base64url"));
    return payload.role === role && payload.ref === ref;
  } catch { return false; }
}

export function validateStagingDeployment(env, linkedProjectId) {
  const ref = env.ONELEDGER_STAGING_PROJECT_REF;
  if (env.ONELEDGER_DEPLOYMENT_ENV !== "staging" || !/^[a-z0-9]{20}$/.test(ref ?? "") || ref === productionDatabase) {
    throw new Error("An explicitly approved non-production project ref is required for a staging build");
  }
  const hostingProject = env.ONELEDGER_STAGING_VERCEL_PROJECT_ID;
  const actualProjectId = env.VERCEL_PROJECT_ID || linkedProjectId;
  if (!/^prj_[a-zA-Z0-9]+$/.test(hostingProject ?? "") || hostingProject !== actualProjectId ||
      (linkedProjectId && linkedProjectId !== hostingProject) ||
      productionProjects.has(hostingProject)) {
    throw new Error("The staging build must run inside its approved Vercel project");
  }
  const api = origin(env.ONELEDGER_STAGING_API_ORIGIN, "Staging API");
  if (productionHosts.has(api.hostname) || api.origin !== origin(env.SITE_URL, "SITE_URL").origin) {
    throw new Error("SITE_URL must match the reviewed staging API and must not use a production hostname");
  }
  const database = "https://" + ref + ".supabase.co";
  for (const key of ["SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_URL"]) {
    if (origin(env[key], key).origin !== database) throw new Error("Server and client URLs must match the staging database");
  }
  if (!keyMatches(env.NEXT_PUBLIC_SUPABASE_ANON_KEY, "anon", ref, env.ONELEDGER_STAGING_PUBLIC_KEY_SHA256) ||
      !keyMatches(env.SUPABASE_SERVICE_ROLE_KEY, "service_role", ref, env.ONELEDGER_STAGING_SERVER_KEY_SHA256)) {
    throw new Error("Staging requires verified public and server-only credentials for its project");
  }
  if (Object.keys(env).some(key => /^(?:NEXT_PUBLIC_|EXPO_PUBLIC_).*(?:SERVICE_ROLE|SECRET_KEY|PRIVATE_KEY|ACCESS_TOKEN|PASSWORD)/i.test(key))) {
    throw new Error("Privileged environment variable found in a public namespace");
  }
  if (outboundSecrets.some(key => Boolean(env[key])) ||
      liveFlags.some(key => env[key] !== undefined && env[key] !== "" && env[key] !== "false")) {
    throw new Error("Live outbound integration credentials or flags are present in staging");
  }
  if (env.MOBILE_API_ENABLED !== "true") throw new Error("Staging requires the mobile API for the QA pass");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    let linkedProjectId;
    try {
      const link = JSON.parse(readFileSync(new URL("../../.vercel/project.json", import.meta.url), "utf8"));
      if (typeof link.projectId !== "string" || !link.projectId) {
        throw new Error("Missing linked project ID");
      }
      linkedProjectId = link.projectId;
    } catch (error) {
      if (error.code !== "ENOENT") {
        throw new Error("Invalid local Vercel project link");
      }
    }
    validateStagingDeployment(process.env, linkedProjectId);
    console.log("Staging backend preflight passed");
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

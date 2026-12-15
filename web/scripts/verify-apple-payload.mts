// Run once against a REAL sandbox payload before enabling billing. It exercises Apple's
// library through our adapter exactly as the routes do, and prints the decoded fields.
// Nothing is stored. Usage (from web/):
//   APPLE_ROOT_CA_PEM="$(cat AppleRootCA-G3.pem)" APPLE_BUNDLE_ID=me.oneledger.app BILLING_APPLE_ALLOW_SANDBOX=true \
//   node --experimental-strip-types scripts/verify-apple-payload.mts <notification|transaction|renewal> <jws>
// Never paste a production customer's payload into a shared terminal or ticket.
import { createAppleVerifier } from "../lib/billing/apple-verifier.ts";

const [kind, jws] = process.argv.slice(2);
if (!["notification", "transaction", "renewal"].includes(kind) || !jws) {
  console.error("usage: verify-apple-payload.mts <notification|transaction|renewal> <jws>");
  process.exit(2);
}
const v = createAppleVerifier({
  rootCertificatesPem: process.env.APPLE_ROOT_CA_PEM ?? "",
  bundleId: process.env.APPLE_BUNDLE_ID ?? "me.oneledger.app",
  appAppleId: process.env.APPLE_APP_APPLE_ID ? Number(process.env.APPLE_APP_APPLE_ID) : null,
  allowSandbox: process.env.BILLING_APPLE_ALLOW_SANDBOX === "true",
  onlineChecks: process.env.BILLING_APPLE_ONLINE_CHECKS !== "false",
});
const r = await v[kind as "notification" | "transaction" | "renewal"](jws);
console.log(JSON.stringify(r, null, 2));
process.exit(r.ok ? 0 : 1);

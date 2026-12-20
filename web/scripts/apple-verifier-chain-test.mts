// Runs Apple's official verification library over genuinely signed payloads, using a throwaway
// certificate chain built here with Apple's extension OIDs. It proves that OUR configuration of the
// library accepts a properly signed payload and refuses a tampered one, a foreign chain, the wrong
// bundle and the wrong environment. It does not prove compatibility with a payload from Apple's own
// servers: use verify-apple-payload.mts with a real sandbox payload for that.
//
//   cd web && node --experimental-strip-types --conditions=react-server scripts/apple-verifier-chain-test.mts
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createPrivateKey, sign } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const BUNDLE = "me.oneledger.app";
const APP_ID = 6846672560;
const dir = mkdtempSync(join(tmpdir(), "apple-chain-"));
const at = (f: string) => join(dir, f);
const ssl = (...a: string[]) => execFileSync("openssl", a, { cwd: dir, stdio: "pipe" });

function chain(name: string) {
  for (const k of ["root", "inter", "leaf"]) ssl("ecparam", "-genkey", "-name", "prime256v1", "-noout", "-out", `${name}-${k}.key`);
  writeFileSync(at("root.ext"), "basicConstraints=critical,CA:TRUE\nkeyUsage=critical,keyCertSign\nsubjectKeyIdentifier=hash\n");
  writeFileSync(at("inter.ext"), "basicConstraints=critical,CA:TRUE\nkeyUsage=critical,keyCertSign\nsubjectKeyIdentifier=hash\nauthorityKeyIdentifier=keyid\n1.2.840.113635.100.6.2.1=ASN1:NULL\n");
  writeFileSync(at("leaf.ext"), "basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature\n1.2.840.113635.100.6.11.1=ASN1:NULL\n");
  const csr = (k: string) => ssl("req", "-new", "-key", `${name}-${k}.key`, "-subj", `/CN=${name} ${k}`, "-out", `${name}-${k}.csr`);
  csr("root"); csr("inter"); csr("leaf");
  ssl("x509", "-req", "-in", `${name}-root.csr`, "-key", `${name}-root.key`, "-days", "30", "-extfile", "root.ext", "-out", `${name}-root.pem`);
  ssl("x509", "-req", "-in", `${name}-inter.csr`, "-CA", `${name}-root.pem`, "-CAkey", `${name}-root.key`, "-CAcreateserial", "-days", "30", "-extfile", "inter.ext", "-out", `${name}-inter.pem`);
  ssl("x509", "-req", "-in", `${name}-leaf.csr`, "-CA", `${name}-inter.pem`, "-CAkey", `${name}-inter.key`, "-CAcreateserial", "-days", "30", "-extfile", "leaf.ext", "-out", `${name}-leaf.pem`);
  const b64 = (k: string) => readFileSync(at(`${name}-${k}.pem`), "utf8").replace(/-----[^-]+-----|\s/g, "");
  const key = createPrivateKey(readFileSync(at(`${name}-leaf.key`)));
  const x5c = [b64("leaf"), b64("inter"), b64("root")];
  return {
    rootPem: readFileSync(at(`${name}-root.pem`), "utf8"),
    jws(payload: object) {
      const part = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
      const head = `${part({ alg: "ES256", x5c })}.${part(payload)}`;
      return `${head}.${sign("sha256", Buffer.from(head), { key, dsaEncoding: "ieee-p1363" }).toString("base64url")}`;
    },
  };
}

try {
  const ours = chain("trusted"), foreign = chain("foreign");
  const { createAppleVerifier } = await import("../lib/billing/apple-verifier.ts");
  const v = createAppleVerifier({ rootCertificatesPem: ours.rootPem, bundleId: BUNDLE, appAppleId: APP_ID, allowSandbox: true, onlineChecks: false });
  const noSandbox = createAppleVerifier({ rootCertificatesPem: ours.rootPem, bundleId: BUNDLE, appAppleId: APP_ID, allowSandbox: false, onlineChecks: false });
  const tx = { transactionId: "1", originalTransactionId: "1", bundleId: BUNDLE, productId: "me.oneledger.vip.monthly", environment: "Sandbox", signedDate: Date.now() };
  const note = (environment: string, extra = {}) => ({ notificationType: "SUBSCRIBED", notificationUUID: "n1", version: "2.0", signedDate: Date.now(),
    data: { environment, bundleId: BUNDLE, appAppleId: APP_ID, signedTransactionInfo: ours.jws({ ...tx, environment }), ...extra } });

  for (const environment of ["Sandbox", "Production"]) {
    assert.equal((await v.transaction(ours.jws({ ...tx, environment }))).ok, true, `${environment} transaction`);
    assert.equal((await v.notification(ours.jws(note(environment)))).ok, true, `${environment} notification`);
  }
  const refused = async (label: string, r: Promise<{ ok: boolean; reason?: string }>) => {
    const out = await r; assert.equal(out.ok, false, label); console.log(`refused  ${label}: ${out.reason}`);
  };
  const good = ours.jws(tx), [h, , s] = good.split(".");
  await refused("tampered payload", v.transaction(`${h}.${Buffer.from(JSON.stringify({ ...tx, productId: "me.oneledger.business.yearly" })).toString("base64url")}.${s}`));
  await refused("chain from another root", v.transaction(foreign.jws(tx)));
  await refused("another app's bundle", v.transaction(ours.jws({ ...tx, bundleId: "evil.app" })));
  await refused("another app's id in production", v.notification(ours.jws(note("Production", { appAppleId: 1 }))));
  await refused("sandbox while sandbox is off", noSandbox.transaction(good));
  await refused("unsigned Xcode transaction", v.transaction(ours.jws({ ...tx, environment: "Xcode" })));
  await refused("garbage", v.transaction("not-a-jws"));
  console.log("apple-verifier-chain-test: all checks passed");
} finally {
  rmSync(dir, { recursive: true, force: true });
}

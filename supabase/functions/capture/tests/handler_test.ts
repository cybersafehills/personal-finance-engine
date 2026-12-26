import { NO_CLUES } from "../../_shared/message-reader/fields.ts";
import { assert, assertEquals } from "jsr:@std/assert@1";
import {
  type CaptureDeps,
  type CaptureRoute,
  handleCapture,
  handlePair,
  type HandlerResult,
  handleTest,
  type PairDeps,
  type PairingEvent,
  type TestDeps,
} from "../handler.ts";

const NOW = new Date("2026-09-03T12:00:00.000Z");
const TOKEN = "olp_ab12" + "cdef0123456789ab"; // matches PAIRING_TOKEN_PATTERN
const SECRET = "pfe_" + "abcdef0123456789ABCD"; // matches DEVICE_SECRET_PATTERN

function recorder() {
  const events: PairingEvent[] = [];
  return {
    events,
    recordEvent: (e: PairingEvent) => {
      events.push(e);
      return Promise.resolve();
    },
  };
}

Deno.test("handlePair: happy path returns device_id + capture_url, never the secret", async () => {
  const rec = recorder();
  const deps: PairDeps = {
    captureUrl: "https://api.oneledger.me/v1/capture",
    recordEvent: rec.recordEvent,
    consumePairingSession: (args) => {
      assert(/^[0-9a-f]{64}$/.test(args.tokenHash));
      assert(/^[0-9a-f]{64}$/.test(args.credentialHash));
      assertEquals(args.credentialPrefix, SECRET.slice(0, 8));
      assertEquals(args.platform, "ios");
      return Promise.resolve({
        ok: true,
        deviceCredentialId: "dc-1",
        connectorInstallationId: "ci-1",
        legacyIngestionConnectionId: "leg-1",
      });
    },
  };

  const res = await handlePair({
    op: "pair",
    pairing_token: TOKEN,
    device_secret: SECRET,
    client_version: "1.0.0",
    platform: "iOS",
    device_label: "My iPhone",
  }, deps);

  assertEquals(res.status, 200);
  assertEquals(res.body.ok, true);
  assertEquals(res.body.device_id, "dc-1");
  assertEquals(res.body.capture_url, "https://api.oneledger.me/v1/capture");
  assert(!JSON.stringify(res.body).includes(SECRET));
  assertEquals(rec.events.at(-1)?.event, "device_paired");
});

Deno.test("handlePair: DB reason codes map to HTTP status and are echoed as error", async () => {
  const cases: Array<[string, number]> = [
    ["PAIRING_EXPIRED", 410],
    ["PAIRING_ALREADY_USED", 409],
    ["PAIRING_NO_ROUTE", 400],
  ];
  for (const [code, status] of cases) {
    const rec = recorder();
    const res = await handlePair({
      op: "pair",
      pairing_token: TOKEN,
      device_secret: SECRET,
      client_version: "1.0.0",
      platform: "ios",
    }, {
      captureUrl: "x/capture",
      recordEvent: rec.recordEvent,
      consumePairingSession: () => Promise.resolve({ ok: false, code }),
    });
    assertEquals(res.status, status);
    assertEquals(res.body.error, code);
    assertEquals(rec.events.at(-1)?.reasonCode, code);
  }
});

Deno.test("handlePair: malformed token / secret rejected before the DB call", async () => {
  let called = false;
  const deps: PairDeps = {
    captureUrl: "x/capture",
    recordEvent: () => Promise.resolve(),
    consumePairingSession: () => {
      called = true;
      return Promise.resolve({ ok: false, code: "PAIRING_INVALID" });
    },
  };
  const badToken = await handlePair({
    op: "pair",
    pairing_token: "nope",
    device_secret: SECRET,
    client_version: "1.0.0",
  }, deps);
  assertEquals(badToken.status, 400);
  assertEquals(badToken.body.error, "PAIRING_INVALID");

  const badSecret = await handlePair({
    op: "pair",
    pairing_token: TOKEN,
    device_secret: "short",
    client_version: "1.0.0",
  }, deps);
  assertEquals(badSecret.status, 400);
  assertEquals(badSecret.body.error, "PAIRING_BAD_CREDENTIAL");

  assertEquals(called, false);
});

function testDeps(overrides: Partial<TestDeps> = {}) {
  const rec = recorder();
  const touched: string[] = [];
  const deps: TestDeps = {
    recordEvent: rec.recordEvent,
    authenticateDevice: () =>
      Promise.resolve({ ok: true, deviceCredentialId: "dc-9" }),
    touchCredential: (id) => {
      touched.push(id);
      return Promise.resolve();
    },
    ...overrides,
  };
  return { deps, events: rec.events, touched };
}

Deno.test("handleTest: valid credential + envelope returns {ok,test} and writes no ledger data", async () => {
  const { deps, events, touched } = testDeps();
  const res: HandlerResult = await handleTest(
    SECRET,
    {
      op: "test",
      client_version: "1.0.0",
      metadata: { test: true },
    },
    deps,
    NOW,
  );

  assertEquals(res.status, 200);
  assertEquals(res.body, { ok: true, test: true });
  assertEquals(touched, ["dc-9"]);
  assertEquals(events.at(-1)?.event, "device_test_succeeded");
});

Deno.test("handleTest: missing / bad credential is a uniform 401", async () => {
  const { deps } = testDeps({
    authenticateDevice: () =>
      Promise.resolve({ ok: false, code: "INVALID_DEVICE_CREDENTIAL" }),
  });
  const noHeader = await handleTest(
    null,
    { client_version: "1.0.0" },
    deps,
    NOW,
  );
  assertEquals(noHeader.status, 401);
  assertEquals(noHeader.body.error, "INVALID_DEVICE_CREDENTIAL");

  const unknown = await handleTest(
    SECRET,
    { client_version: "1.0.0" },
    deps,
    NOW,
  );
  assertEquals(unknown.status, 401);
  assertEquals(unknown.body.error, "INVALID_DEVICE_CREDENTIAL");
});

Deno.test("handleTest: a bad envelope is rejected and audited, credential untouched", async () => {
  const { deps, events, touched } = testDeps();
  const res = await handleTest(
    SECRET,
    {
      op: "test",
      client_version: "bogus",
    },
    deps,
    NOW,
  );
  assertEquals(res.status, 400);
  assertEquals(res.body.error, "INVALID_CAPTURE_PAYLOAD");
  assertEquals(touched.length, 0);
  assertEquals(events.at(-1)?.event, "capture_rejected");
});

// ---------------------------------------------------------------------------
// op:"capture"
// ---------------------------------------------------------------------------

const MTN_SMS =
  "TxId:29946098339*S*Your payment of 4,000 RWF to KMLVIO CENTER AND MILK ZONE SHOP 093011 was completed at 2026-08-18 11:02:56. Balance: 3,675 RWF. Fee 0 RWF.*EN#";

const ROUTE: CaptureRoute = {
  deviceCredentialId: "dc-7",
  connectorInstallationId: "ci-7",
  legacyIngestionConnectionId: "leg-7",
  financialSourceId: "fs-7",
  workspaceId: "ws-7",
  accountId: "acc-7",
};

function captureDeps(overrides: Partial<CaptureDeps> = {}) {
  const rec = recorder();
  const inserts: Array<Record<string, unknown>> = [];
  const touched: string[] = [];
  const deps: CaptureDeps = {
    recordEvent: rec.recordEvent,
    authenticateDevice: () => Promise.resolve({ ok: true, route: ROUTE }),
    recordRawEvent: (args) => {
      inserts.push(args as unknown as Record<string, unknown>);
      return Promise.resolve({ outcome: "queued", eventId: "evt-1" });
    },
    chooseWallet: () =>
      Promise.resolve({ ok: false, reason: "NO_MATCHING_WALLET" }),
    touchCredential: (deviceCredentialId) => {
      touched.push(deviceCredentialId);
      return Promise.resolve();
    },
    ...overrides,
  };
  return { deps, events: rec.events, inserts, touched };
}

Deno.test("handleCapture: valid MTN message → 202 queued + capture_accepted, canonical route passed through", async () => {
  const { deps, events, inserts, touched } = captureDeps();
  const res: HandlerResult = await handleCapture(
    SECRET,
    {
      op: "capture",
      message: MTN_SMS,
      received_at: "2026-09-03T11:59:00.000Z",
      client_version: "1.0.0",
    },
    deps,
    NOW,
  );

  assertEquals(res.status, 202);
  assertEquals(res.body, { ok: true, status: "queued", event_id: "evt-1" });
  assertEquals(events.at(-1)?.event, "capture_accepted");
  assertEquals(inserts.length, 1);
  assertEquals(inserts[0].providerKey, "mtn_momo");
  assertEquals(
    (inserts[0].route as CaptureRoute).legacyIngestionConnectionId,
    "leg-7",
  );
  assert(/^[0-9a-f]{64}$/.test(inserts[0].payloadHash as string));
  // The pairing wizard's Verify step polls last_used_at to know the
  // connection is live - a successful capture must stamp it.
  assertEquals(touched, ["dc-7"]);
});

Deno.test("handleCapture: redelivery → 200 duplicate, no capture_accepted", async () => {
  const { deps, events } = captureDeps({
    recordRawEvent: () =>
      Promise.resolve({ outcome: "duplicate", eventId: "evt-1" }),
  });
  const res = await handleCapture(
    SECRET,
    {
      op: "capture",
      message: MTN_SMS,
      client_version: "1.0.0",
    },
    deps,
    NOW,
  );
  assertEquals(res.status, 200);
  assertEquals(res.body, { ok: true, status: "duplicate" });
  assert(!events.some((e) => e.event === "capture_accepted"));
});

Deno.test("handleCapture: unknown provider → 422, no evidence write, capture_rejected, credential still touched", async () => {
  let recorded = false;
  const { deps, events, touched } = captureDeps({
    recordRawEvent: () => {
      recorded = true;
      return Promise.resolve({ outcome: "queued", eventId: "x" });
    },
  });
  const res = await handleCapture(
    SECRET,
    {
      op: "capture",
      message: "RWF 5,000 sent to TEST PERSON.",
      client_version: "1.0.0",
    },
    deps,
    NOW,
  );
  assertEquals(res.status, 422);
  assertEquals(res.body.error, "UNKNOWN_PROVIDER");
  assertEquals(recorded, false);
  assertEquals(events.at(-1)?.reasonCode, "UNKNOWN_PROVIDER");
  // Readiness only asks "did this device successfully reach us", not "did
  // this specific message parse" - an unrecognised message still proves
  // the pairing pipeline itself works end to end.
  assertEquals(touched, ["dc-7"]);
});

Deno.test("handleCapture: bad envelope → 400 + capture_rejected, nothing written, credential NOT touched", async () => {
  let recorded = false;
  const { deps, events, touched } = captureDeps({
    recordRawEvent: () => {
      recorded = true;
      return Promise.resolve({ outcome: "queued", eventId: "x" });
    },
  });
  const res = await handleCapture(
    SECRET,
    {
      op: "capture",
      client_version: "nope",
    },
    deps,
    NOW,
  );
  assertEquals(res.status, 400);
  assertEquals(res.body.error, "INVALID_CAPTURE_PAYLOAD");
  assertEquals(recorded, false);
  assertEquals(events.at(-1)?.event, "capture_rejected");
  // A malformed request from an authenticated device is not evidence the
  // pipeline works - only a well-formed one should mark the connection live.
  assertEquals(touched, []);
});

Deno.test("handleCapture: missing / bad / unknown credential → uniform 401, no oracle", async () => {
  const rejecting = captureDeps({
    authenticateDevice: () => Promise.resolve({ ok: false }),
  });
  for (
    const key of [null, "not-a-secret", SECRET] as Array<string | null>
  ) {
    const res = await handleCapture(
      key,
      {
        op: "capture",
        message: MTN_SMS,
        client_version: "1.0.0",
      },
      rejecting.deps,
      NOW,
    );
    assertEquals(res.status, 401);
    assertEquals(res.body.error, "INVALID_DEVICE_CREDENTIAL");
  }
});

Deno.test("handleCapture: never returns a transaction id / never claims a ledger write", async () => {
  const { deps } = captureDeps();
  const res = await handleCapture(
    SECRET,
    {
      op: "capture",
      message: MTN_SMS,
      client_version: "1.0.0",
    },
    deps,
    NOW,
  );
  const s = JSON.stringify(res.body);
  assert(!s.includes("transaction_id"));
  assert(!s.includes('"processed"'));
  assertEquals(res.body.status, "queued");
});

const AIRTEL_SMS =
  "Airtel Money: You sent RWF 2,000 to TEST PERSON. Bal RWF 5,500. TID 90000000001.";

function captureOf(message: string) {
  return {
    op: "capture",
    message,
    received_at: "2026-09-03T11:59:00.000Z",
    client_version: "1.0.0",
  };
}

Deno.test("handleCapture: an Airtel message with no Airtel wallet is refused and never stored", async () => {
  const { deps, events, inserts } = captureDeps();
  const res = await handleCapture(SECRET, captureOf(AIRTEL_SMS), deps, NOW);
  assertEquals(res.status, 422);
  assertEquals(res.body, { ok: false, error: "NO_MATCHING_WALLET" });
  assertEquals(events.at(-1)?.reasonCode, "NO_MATCHING_WALLET");
  assertEquals(inserts.length, 0);
});

Deno.test("handleCapture: an Airtel message is kept when the person has an Airtel wallet", async () => {
  const { deps, inserts } = captureDeps({
    chooseWallet: () =>
      Promise.resolve({ ok: true, walletId: "airtel-1", rerouted: true }),
  });
  const res = await handleCapture(SECRET, captureOf(AIRTEL_SMS), deps, NOW);
  assertEquals(res.status, 202);
  assertEquals(inserts[0].providerKey, "airtel_money");
});

Deno.test("handleCapture: an MTN message is stored without looking for another wallet", async () => {
  let looked = false;
  const { deps, inserts } = captureDeps({
    chooseWallet: () => {
      looked = true;
      return Promise.resolve({ ok: false, reason: "NO_MATCHING_WALLET" });
    },
  });
  await handleCapture(SECRET, captureOf(MTN_SMS), deps, NOW);
  assertEquals(inserts.length, 1);
  assertEquals(looked, false);
});

Deno.test("handleCapture: an unsigned but referenced payment is kept, so the person can be asked", async () => {
  const { deps, inserts } = captureDeps();
  const res = await handleCapture(
    SECRET,
    {
      op: "capture",
      message:
        "5000 RWF has been successfully sent to JANE DOE 2507*****111 . Ref. X1 77120045 on 01 Dec 2026 at 10:00",
      client_version: "1.0.0",
    },
    deps,
    NOW,
  );
  assertEquals(res.status, 202);
  assertEquals(inserts[0].providerKey, "unsigned_sms");
});

Deno.test("handleCapture: a payment with several matching wallets is kept, so the person can be asked", async () => {
  const { deps, inserts } = captureDeps({
    chooseWallet: () =>
      Promise.resolve({ ok: false, reason: "SEVERAL_MATCHING_WALLETS" }),
  });
  const res = await handleCapture(
    SECRET,
    {
      op: "capture",
      message:
        "Airtel Money: You have sent RWF 5,000 to JANE DOE 0730000111. TID: MP261201.1000.A00001. Balance: RWF 9,000.",
      client_version: "1.0.0",
    },
    deps,
    NOW,
  );
  assertEquals(res.status, 202);
  assertEquals(inserts.length, 1);
});

Deno.test("handleCapture: a code or an offer is left out without an error, and never stored", async () => {
  for (
    const message of [
      "627000 is your one-time password to confirm a transfer of RWF 5,000. Do not share it.",
      "627000 is your one-time password to complete your payment of RWF 5,000.",
      "Your OTP is 627000. Use it to complete a deposit of RWF 5,000.",
      "Get up to RWF 500,000 today with our new offer.",
    ]
  ) {
    let recorded = false;
    const { deps, events, touched } = captureDeps({
      recordRawEvent: () => {
        recorded = true;
        return Promise.resolve({ outcome: "queued", eventId: "x" });
      },
    });
    const res = await handleCapture(
      SECRET,
      { op: "capture", message, client_version: "1.0.0" },
      deps,
      NOW,
    );
    assertEquals(res.status, 200, message);
    assertEquals(res.body, { ok: true, status: "ignored" });
    assertEquals(recorded, false);
    assertEquals(events.at(-1)?.reasonCode, "NOT_A_TRANSACTION");
    assertEquals(touched, ["dc-7"]);
  }
});

Deno.test("handleCapture: money that moved is never passed off as left out", async () => {
  for (
    const message of [
      "RWF 5,000 sent to TEST PERSON. Never share your OTP.",
      "RWF 5,000 sent to TEST PERSON. Questions? Call 4000.",
      "RWF 5,000 paid to TEST SHOP. Your OTP is 627000.",
    ]
  ) {
    const { deps } = captureDeps();
    const res = await handleCapture(
      SECRET,
      { op: "capture", message, client_version: "1.0.0" },
      deps,
      NOW,
    );
    assertEquals(res.body.error, "UNKNOWN_PROVIDER", message);
  }
});

Deno.test("handleCapture: a bank message that never names its bank goes to the bank wallet", async () => {
  const asked: unknown[] = [];
  const { deps } = captureDeps({
    chooseWallet: (_route, owner, digits) => {
      asked.push([owner, digits]);
      return Promise.resolve({ ok: true, walletId: "bank", rerouted: true });
    },
  });
  const res = await handleCapture(
    SECRET,
    {
      op: "capture",
      message:
        "You have sent RWF 5,000 to TEST PERSON Successfully. Reference: FTCM26001TEST9",
      client_version: "1.0.0",
    },
    deps,
    NOW,
  );
  assertEquals(res.body.status, "queued");
  assertEquals(asked, [[
    { provider: "bank_sms", institution: "bank_of_kigali" },
    NO_CLUES,
  ]]);
});

Deno.test("handleCapture: a bank payment in words never seen before is taken, with or without a bank wallet", async () => {
  const message =
    "20000.00 RWF has been successfully sent to Test PERSON 0*****1234 . Ref. XE11A111B1E11 on 16/12/2026 at 12:21 CAT. Balance: RWF 641.92 Charges RWF 20.00, SMS alert charge RWF 4.00";
  for (
    const choice of [
      { ok: false, reason: "SEVERAL_MATCHING_WALLETS" },
      { ok: false, reason: "NO_MATCHING_WALLET" },
    ] as const
  ) {
    const { deps } = captureDeps({
      chooseWallet: () => Promise.resolve(choice),
    });
    const res = await handleCapture(
      SECRET,
      { op: "capture", message, client_version: "1.0.0" },
      deps,
      NOW,
    );
    assertEquals(res.body.status, "queued");
  }
});

// ---- the sender the phone names (Shortcut 3.3.0)

const capture = (message: string, sender: unknown, deps: CaptureDeps) =>
  handleCapture(
    SECRET,
    {
      op: "capture",
      message,
      client_version: "3.3.0",
      metadata: { sender },
    },
    deps,
    NOW,
  );
const NAMELESS =
  "You have received RWF 9,000 from TEST SENDER. Balance RWF 12,000. Ref AB1234567";

Deno.test("handleCapture: the sender names the bank the text does not", async () => {
  const owners: unknown[] = [];
  const { deps, inserts } = captureDeps({
    chooseWallet: (_route, owner) => {
      owners.push(owner);
      return Promise.resolve({ ok: true, walletId: "eq", rerouted: true });
    },
  });
  const res = await capture(NAMELESS, "EQUITYBANK", deps);
  assertEquals(res.status, 202);
  assertEquals(owners, [{ provider: "bank_sms", institution: "equity" }]);
  assertEquals(inserts[0].providerKey, "bank_sms");
  assertEquals(inserts[0].senderProvider, "equity");
});

Deno.test("handleCapture: a person's name or number is never kept", async () => {
  for (const sender of ["Jean Test", "+250788000000", "", null, 7, {}]) {
    const { deps, inserts } = captureDeps();
    const res = await capture(MTN_SMS, sender, deps);
    assertEquals(res.status, 202);
    assertEquals(
      inserts[0].senderProvider,
      typeof sender === "string" && sender ? "not_known" : "empty",
    );
    if (typeof sender === "string" && sender) {
      assert(!JSON.stringify(inserts).includes(sender));
    }
  }
});

Deno.test("handleCapture: a sender does not make a promotion a payment", async () => {
  const { deps, inserts } = captureDeps();
  const res = await capture(
    "Get a loan of up to RWF 500,000 today. Apply now!",
    "EQUITYBANK",
    deps,
  );
  assertEquals(res.body.status, "ignored");
  assertEquals(inserts.length, 0);
});

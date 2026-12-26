import { assert, assertEquals } from "jsr:@std/assert@1";
import {
  normalizeInboundMessage,
  type PipelineDeps,
  type PipelineResult,
  type TransactionInsertRow,
} from "../ingestion-pipeline.ts";
import type { PolicyClassification } from "../../ingest-momo/types.ts";

const MERCHANT_SMS =
  "TxId:29946098339*S*Your payment of 4,000 RWF to KMLVIO CENTER AND MILK ZONE SHOP 093011 was completed at 2026-08-18 11:02:56. Balance: 3,675 RWF. Fee 0 RWF.*EN#";
const RECEIVED_SMS =
  "You have received 7500 RWF from Ogabor JULIUS INEJI (*********901) at 2026-08-18 10:37:10 . Balance:7675 RWF. FT Id: 29945559123";
const UNPARSEABLE_RWF =
  "You have topped up your account with 5000 RWF. Ref: ABC123";

const ROUTE = {
  workspaceId: "ws-1",
  accountId: "acc-1",
  ingestionConnectionId: "conn-1",
  financialSourceId: "fs-1",
  sourceMaskedIdentifier: "•••• 3456",
};
const REFS = { momoMessageId: "mm-1", rawFinancialEventId: "rfe-1" };
const INPUT = {
  rawMessage: MERCHANT_SMS,
  deviceReceivedAt: "2026-08-18T11:03:00+02:00",
  providerKey: "mtn_momo",
};

const EMPTY_CLASS: PolicyClassification = {
  normalizedMerchantName: null,
  category: null,
  subcategory: null,
  categorySource: null,
  categoryConfidence: null,
  suggestedCategory: null,
  suggestedSubcategory: null,
  decisionStatus: "uncategorized",
  matchedPolicyId: null,
  explanation: null,
};

function fakeDeps(over: Partial<PipelineDeps> = {}) {
  const calls = {
    markMomoMessage: [] as Array<[string, string]>,
    finalizeRawEvent: [] as Array<Record<string, unknown>>,
    processingErrors: [] as string[],
    questions: [] as Array<[string, string]>,
    categoryHistory: 0,
    sweep: 0,
    touch: 0,
    reconcile: 0,
    inserted: null as TransactionInsertRow | null,
  };
  const deps: PipelineDeps = {
    chooseWallet: (boundAccountId) =>
      Promise.resolve({
        ok: true,
        walletId: boundAccountId,
        rerouted: false,
      }),
    findActiveAccount: () =>
      Promise.resolve({
        id: "acc-1",
        workspace_id: "ws-1",
        is_active: true,
        archived_at: null,
        financial_source_id: "fs-1",
        source_masked_identifier: "•••• 3456",
      }),
    findTransactionByExternalId: () => Promise.resolve(null),
    classify: () => Promise.resolve(EMPTY_CLASS),
    computeFingerprint: () => Promise.resolve("fp-abc"),
    countDuplicateCandidates: () => Promise.resolve(0),
    insertTransaction: (row) => {
      calls.inserted = row;
      return Promise.resolve({ ok: true, id: "txn-1" });
    },
    finalizeRawEvent: (_id, patch) => {
      calls.finalizeRawEvent.push(patch as Record<string, unknown>);
      return Promise.resolve();
    },
    markMomoMessage: (id, status) => {
      calls.markMomoMessage.push([id, status]);
      return Promise.resolve();
    },
    openQuestion: (id, q) => {
      calls.questions.push([id, q.reason]);
      return Promise.resolve();
    },
    insertProcessingError: (_id, e) => {
      calls.processingErrors.push(e.errorCode);
      return Promise.resolve();
    },
    insertCategoryHistory: () => {
      calls.categoryHistory++;
      return Promise.resolve();
    },
    reconcilePaymentIntents: () => {
      calls.reconcile++;
      return Promise.resolve();
    },
    sweepBudgetThresholds: () => {
      calls.sweep++;
      return Promise.resolve();
    },
    touchConnection: () => {
      calls.touch++;
      return Promise.resolve();
    },
    ...over,
  };
  return { deps, calls };
}

Deno.test("pipeline: parseable merchant payment → processed, correct ledger row + best-effort steps", async () => {
  const { deps, calls } = fakeDeps();
  const res: PipelineResult = await normalizeInboundMessage(
    INPUT,
    ROUTE,
    REFS,
    deps,
  );
  assertEquals(res, { status: "processed", transactionId: "txn-1" });
  const row = calls.inserted!;
  assertEquals(row.source, "mtn_momo");
  assertEquals(row.direction, "out");
  assertEquals(row.amount_rwf, 4000);
  assertEquals(row.fee_rwf, 0);
  assertEquals(row.momo_message_id, "mm-1");
  assertEquals(row.external_transaction_id, "29946098339");
  assert(row.principal_effect_rwf !== null && row.principal_effect_rwf < 0);
  assertEquals(row.dedupe_state, "unique");
  assertEquals(row.dedupe_fingerprint, "fp-abc");
  assertEquals(
    calls.finalizeRawEvent.at(-1),
    {
      parseStatus: "normalized",
      canonicalTransactionId: "txn-1",
      financialSourceId: "fs-1",
    },
  );
  assertEquals(calls.markMomoMessage.at(-1), ["mm-1", "processed"]);
  assertEquals([
    calls.categoryHistory,
    calls.sweep,
    calls.touch,
    calls.reconcile,
  ], [1, 1, 1, 1]);
});

Deno.test("pipeline: an incoming message computes a positive principal effect", async () => {
  const { deps, calls } = fakeDeps();
  await normalizeInboundMessage(
    { ...INPUT, rawMessage: RECEIVED_SMS },
    ROUTE,
    REFS,
    deps,
  );
  assertEquals(calls.inserted!.direction, "in");
  assert(calls.inserted!.principal_effect_rwf! > 0);
});

Deno.test("pipeline: RWF-but-unparseable → needs_review, momo_message needs_review, evidence rejected, processing_error", async () => {
  const { deps, calls } = fakeDeps();
  const res = await normalizeInboundMessage(
    { ...INPUT, rawMessage: UNPARSEABLE_RWF },
    ROUTE,
    REFS,
    deps,
  );
  assertEquals(res, { status: "needs_review" });
  assertEquals(calls.markMomoMessage, [["mm-1", "needs_review"]]);
  assertEquals(calls.finalizeRawEvent, [{ parseStatus: "rejected" }]);
  assertEquals(calls.processingErrors, ["UNRECOGNIZED_MOMO_FORMAT"]);
  assertEquals(calls.inserted, null);
});

Deno.test("pipeline: a provider we do not read is not parsed → needs_review", async () => {
  const { deps } = fakeDeps();
  const res = await normalizeInboundMessage(
    { ...INPUT, providerKey: "some_wallet" },
    ROUTE,
    REFS,
    deps,
  );
  assertEquals(res.status, "needs_review");
});

Deno.test("pipeline: known external_transaction_id → duplicate_transaction, evidence superseded, no insert", async () => {
  const { deps, calls } = fakeDeps({
    findTransactionByExternalId: () => Promise.resolve({ id: "txn-existing" }),
  });
  const res = await normalizeInboundMessage(INPUT, ROUTE, REFS, deps);
  assertEquals(res, {
    status: "duplicate_transaction",
    transactionId: "txn-existing",
  });
  assertEquals(calls.finalizeRawEvent, [{
    parseStatus: "superseded",
    canonicalTransactionId: "txn-existing",
  }]);
  assertEquals(calls.inserted, null);
});

Deno.test("pipeline: archived account → account_unavailable, momo_message failed, no insert", async () => {
  const { deps, calls } = fakeDeps({
    findActiveAccount: () =>
      Promise.resolve({
        id: "acc-1",
        workspace_id: "ws-1",
        is_active: false,
        archived_at: "2026-01-01T00:00:00Z",
        financial_source_id: "fs-1",
        source_masked_identifier: null,
      }),
  });
  const res = await normalizeInboundMessage(INPUT, ROUTE, REFS, deps);
  assertEquals(res, { status: "account_unavailable" });
  assertEquals(calls.markMomoMessage, [["mm-1", "failed"]]);
  assertEquals(calls.processingErrors, ["ACCOUNT_UNAVAILABLE"]);
  assertEquals(calls.inserted, null);
});

Deno.test("pipeline: every parseable fixture computes an accounting effect without the accounting_failed branch", async () => {
  // computeAccountingEffect only throws on inputs the parser cannot produce
  // (negative / non-integer amounts) - the branch is defence-in-depth. Real
  // parser output must always pass it.
  for (const sms of [MERCHANT_SMS, RECEIVED_SMS]) {
    const { deps } = fakeDeps();
    const res = await normalizeInboundMessage(
      { ...INPUT, rawMessage: sms },
      ROUTE,
      REFS,
      deps,
    );
    assert(
      res.status !== "accounting_failed",
      `${sms.slice(0, 30)} → ${res.status}`,
    );
  }
});

Deno.test("pipeline: transaction insert error → db_error, momo_message failed, processing_error", async () => {
  const { deps, calls } = fakeDeps({
    insertTransaction: () =>
      Promise.resolve({ ok: false, message: "duplicate key" }),
  });
  const res = await normalizeInboundMessage(INPUT, ROUTE, REFS, deps);
  assertEquals(res, { status: "db_error" });
  assertEquals(calls.markMomoMessage, [["mm-1", "failed"]]);
  assertEquals(calls.processingErrors, ["TRANSACTION_INSERT_FAILED"]);
});

Deno.test("pipeline: fingerprint candidates > 0 → row stamped possible_duplicate, still processed", async () => {
  const lookups: Array<[string, string]> = [];
  const { deps, calls } = fakeDeps({
    countDuplicateCandidates: (fingerprint, workspaceId) => {
      lookups.push([fingerprint, workspaceId]);
      return Promise.resolve(2);
    },
  });
  const res = await normalizeInboundMessage(INPUT, ROUTE, REFS, deps);
  assertEquals(res.status, "processed");
  assertEquals(calls.inserted!.dedupe_state, "possible_duplicate");
  // Tenant scope: the lookup is bound to the ingesting workspace.
  assertEquals(lookups, [["fp-abc", "ws-1"]]);
});

Deno.test("pipeline: a throwing best-effort dep does not fail the ingestion", async () => {
  const { deps } = fakeDeps({
    sweepBudgetThresholds: () => Promise.reject(new Error("boom")),
    touchConnection: () => Promise.reject(new Error("boom")),
    insertCategoryHistory: () => Promise.reject(new Error("boom")),
    finalizeRawEvent: () => Promise.reject(new Error("boom")),
  });
  const res = await normalizeInboundMessage(INPUT, ROUTE, REFS, deps);
  assertEquals(res, { status: "processed", transactionId: "txn-1" });
});

Deno.test("pipeline: sorts the new transaction into a person/merchant, and a failure there never fails ingestion", async () => {
  let sorted = 0;
  const ok = fakeDeps({
    sortCounterparties: () => {
      sorted++;
      return Promise.resolve();
    },
  });
  assertEquals(
    (await normalizeInboundMessage(INPUT, ROUTE, REFS, ok.deps)).status,
    "processed",
  );
  assertEquals(sorted, 1);

  const failing = fakeDeps({
    sortCounterparties: () => Promise.reject(new Error("boom")),
  });
  assertEquals(
    await normalizeInboundMessage(INPUT, ROUTE, REFS, failing.deps),
    { status: "processed", transactionId: "txn-1" },
  );
});

Deno.test("pipeline: a failing fingerprint lookup leaves the row unique", async () => {
  const { deps, calls } = fakeDeps({
    computeFingerprint: () => Promise.reject(new Error("rpc down")),
  });
  const res = await normalizeInboundMessage(INPUT, ROUTE, REFS, deps);
  assertEquals(res.status, "processed");
  assertEquals(calls.inserted!.dedupe_state, "unique");
  assertEquals(calls.inserted!.dedupe_fingerprint, null);
});

const AIRTEL_SMS =
  "Airtel Money: You have sent RWF 2,000 to TEST PERSON. Fee RWF 20. Balance: RWF 5,500. TID 90000000001";

Deno.test("pipeline: an Airtel message is recorded in the Airtel wallet, as Airtel", async () => {
  const looked: string[] = [];
  const { deps, calls } = fakeDeps({
    chooseWallet: () =>
      Promise.resolve({ ok: true, walletId: "airtel-1", rerouted: true }),
    findActiveAccount: (id) => {
      looked.push(id);
      return Promise.resolve({
        id,
        workspace_id: "ws-1",
        is_active: true,
        archived_at: null,
        financial_source_id: "fs-airtel",
        source_masked_identifier: null,
      });
    },
  });
  const res = await normalizeInboundMessage(
    { ...INPUT, rawMessage: AIRTEL_SMS, providerKey: "airtel_money" },
    ROUTE,
    REFS,
    deps,
  );
  assertEquals(res.status, "processed");
  assertEquals(looked, ["airtel-1"]);
  assertEquals(calls.inserted!.source, "airtel_money");
  assertEquals(calls.inserted!.account_id, "airtel-1");
  assertEquals(calls.inserted!.amount_rwf, 2000);
  assertEquals(calls.inserted!.parser_version, "adaptive-reader-v1");
  assertEquals(calls.finalizeRawEvent.at(-1)?.financialSourceId, null);
});

Deno.test("pipeline: no wallet of that provider → kept for review, never recorded elsewhere", async () => {
  const { deps, calls } = fakeDeps({
    chooseWallet: () =>
      Promise.resolve({ ok: false, reason: "NO_MATCHING_WALLET" }),
  });
  const res = await normalizeInboundMessage(
    { ...INPUT, rawMessage: AIRTEL_SMS, providerKey: "airtel_money" },
    ROUTE,
    REFS,
    deps,
  );
  assertEquals(res.status, "needs_review");
  assertEquals(calls.inserted, null);
  assertEquals(calls.processingErrors, ["NO_MATCHING_WALLET"]);
});

Deno.test("pipeline: a failed wallet lookup is retried, never guessed", async () => {
  const { deps, calls } = fakeDeps({
    chooseWallet: () => Promise.reject(new Error("down")),
  });
  const res = await normalizeInboundMessage(INPUT, ROUTE, REFS, deps);
  assertEquals(res.status, "db_error");
  assertEquals(calls.inserted, null);
});

const RETURNED_SMS =
  "Airtel Money: RWF 3,000 has been reversed to your wallet. TID: CI260101.1200.H00001. Balance: RWF 9,000.";

Deno.test("pipeline: an unsure message is kept, asked about, and never recorded", async () => {
  const { deps, calls } = fakeDeps();
  const res = await normalizeInboundMessage(
    { ...INPUT, rawMessage: RETURNED_SMS, providerKey: "airtel_money" },
    ROUTE,
    REFS,
    deps,
  );
  assertEquals(res.status, "needs_review");
  assertEquals(calls.inserted, null);
  assertEquals(calls.questions, [["mm-1", "money_returned"]]);
});

Deno.test("pipeline: a message that is no payment raises no question", async () => {
  const { deps, calls } = fakeDeps();
  await normalizeInboundMessage(
    {
      ...INPUT,
      rawMessage: "Y'ello, get 1GB at only 500 RWF. Dial *345# to buy.",
    },
    ROUTE,
    REFS,
    deps,
  );
  assertEquals(calls.inserted, null);
  assertEquals(calls.questions, []);
});

Deno.test("pipeline: several wallets fit → asked which; none fits → silent", async () => {
  for (
    const [reason, asked] of [
      ["SEVERAL_MATCHING_WALLETS", 1],
      ["NO_MATCHING_WALLET", 0],
    ] as const
  ) {
    const { deps, calls } = fakeDeps({
      chooseWallet: () => Promise.resolve({ ok: false, reason }),
    });
    await normalizeInboundMessage(
      { ...INPUT, rawMessage: AIRTEL_SMS, providerKey: "airtel_money" },
      ROUTE,
      REFS,
      deps,
    );
    assertEquals(calls.inserted, null);
    assertEquals(calls.questions.length, asked);
  }
});

Deno.test("pipeline: a question that cannot be saved does not lose the message", async () => {
  const { deps } = fakeDeps({
    openQuestion: () => Promise.reject(new Error("down")),
  });
  const res = await normalizeInboundMessage(
    { ...INPUT, rawMessage: RETURNED_SMS, providerKey: "airtel_money" },
    ROUTE,
    REFS,
    deps,
  );
  assertEquals(res.status, "needs_review");
});

Deno.test("pipeline: a payment nobody signed is asked about, never recorded", async () => {
  const { deps, calls } = fakeDeps();
  const res = await normalizeInboundMessage(
    {
      rawMessage:
        "5,000 RWF has been successfully sent to JANE DOE 2507*****111 . Ref. X1 77120045 on 01 Dec 2026 at 10:00",
      deviceReceivedAt: "2026-12-01T10:01:00+02:00",
      providerKey: "unsigned_sms",
    },
    ROUTE,
    REFS,
    deps,
  );
  assertEquals(res.status, "needs_review");
  assertEquals(calls.inserted, null);
  assertEquals(calls.questions, [["mm-1", "unclear_details"]]);
});

Deno.test("pipeline: a bank's receipt and its alert make one transaction, in either order", async () => {
  const receipt =
    "TRANSFER - MTN mobile money Credited account: 250780111222 Debited account: 100000007341 Amount: RWF 18,500 Transaction Charge: RWF 150 Event #: FTCM26341QWRT Status: COMPLETED Date: 12/7/26, 4:26 PM Channel:MOBILE Available Balance: RWF 61,450 For enquiry call BK: 250780000000";
  const notice =
    "Bank of Kigali Alert Notification - Account Debited A/c No.: ********7341 Txn Des: Transfer Txn Amt: RWF18,500.00DR Txn Date: 7 DEC 2026 Tx Ref:FTCM26341QWRT A/c Balance: RWF61,450.00 For enquiry call BK: 250780000000";
  const alert =
    "Dear KEZA DIVINE, your account ********7341 has been debited RWF18,500. Ref: FT26341ABCD on 07-12-2026 16:27:10. Txn Description: Transfer. Txn Charge: RWF150. Notification Charge: RWF0. Available Balance: RWF61,450. For inquiries call BK: 250780000000.";
  // The notice gives only the day, and can come at once, later or the day after.
  for (
    const [order, noticeAt] of [
      [[receipt, notice, alert], "2026-12-07T16:28:00+02:00"],
      [[alert, receipt, notice], "2026-12-07T16:28:00+02:00"],
      [[alert, receipt, notice], "2026-12-07T17:10:00+02:00"],
      [[alert, receipt, notice], "2026-12-08T08:00:00+02:00"],
      [[notice, alert, receipt], "2026-12-07T17:10:00+02:00"],
      [[notice, alert, receipt], "2026-12-08T08:00:00+02:00"],
    ] as const
  ) {
    const ledger: TransactionInsertRow[] = [];
    const statuses: string[] = [];
    for (const rawMessage of order) {
      const { deps } = fakeDeps({
        findTransactionByExternalId: (id) =>
          Promise.resolve(
            ledger.some((t) => t.external_transaction_id === id)
              ? { id: "txn-0" }
              : null,
          ),
        findRecordedNear: (near) =>
          Promise.resolve(
            ledger.filter((t) =>
              t.account_id === near.walletId &&
              t.amount_rwf === near.amountRwf &&
              t.direction === near.direction
            ).map((t) => ({
              id: "txn-0",
              externalId: t.external_transaction_id,
              balanceAfter: t.balance_after_rwf,
              fingerprint: t.dedupe_fingerprint,
              occurredAt: t.occurred_at,
              timeFrom: String(t.metadata.occurred_at_from),
            })),
          ),
        insertTransaction: (row) => {
          ledger.push(row);
          return Promise.resolve({ ok: true, id: `txn-${ledger.length - 1}` });
        },
      });
      const r = await normalizeInboundMessage(
        {
          rawMessage,
          deviceReceivedAt: rawMessage === notice
            ? noticeAt
            : "2026-12-07T16:28:00+02:00",
          providerKey: "bank_sms",
        },
        ROUTE,
        REFS,
        deps,
      );
      statuses.push(r.status);
    }
    assertEquals(
      statuses.join(),
      [
        "processed",
        "duplicate_transaction",
        "duplicate_transaction",
      ].join(),
    );
    assertEquals(ledger.length, 1);
  }
});

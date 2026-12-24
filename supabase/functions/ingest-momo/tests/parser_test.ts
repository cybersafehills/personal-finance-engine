import { assertEquals, assertNotEquals } from "jsr:@std/assert@1";
import { parseMomoMessage } from "../parser.ts";
import {
  airtimeMessage,
  airtimeRegressionMessage,
  failedTransactionMessage,
  merchantPaymentMessage,
  parserTestCases,
  sendMoneyMessage,
} from "./fixtures.ts";

// ===========================================================================
// Table-driven matrix: every supported format (and every unknown-format
// safety case) is verified field-by-field from a single source of truth in
// fixtures.ts. See parserTestCases for the full list.
// ===========================================================================

for (const testCase of parserTestCases) {
  Deno.test(`parser matrix: ${testCase.name}`, () => {
    const parsed = parseMomoMessage(testCase.raw);

    if (testCase.expected === null) {
      assertEquals(
        parsed,
        null,
        `expected "${testCase.name}" to be rejected (null), but it parsed`,
      );
      return;
    }

    if (parsed === null) {
      throw new Error(
        `expected "${testCase.name}" to parse, but parser returned null`,
      );
    }

    const expected = testCase.expected;

    assertEquals(
      parsed.external_transaction_id,
      expected.external_transaction_id,
    );
    assertEquals(parsed.transaction_type, expected.transaction_type);
    assertEquals(parsed.direction, expected.direction);
    assertEquals(parsed.status, expected.status);
    assertEquals(parsed.amount_rwf, expected.amount_rwf);
    assertEquals(parsed.fee_rwf, expected.fee_rwf);
    assertEquals(parsed.balance_after_rwf, expected.balance_after_rwf);
    assertEquals(parsed.counterparty_name, expected.counterparty_name);
    assertEquals(
      parsed.counterparty_reference,
      expected.counterparty_reference,
    );
    assertEquals(parsed.occurred_at, expected.occurred_at);
    assertEquals(parsed.metadata.parser_pattern, expected.parser_pattern);
  });
}

// ===========================================================================
// Dedicated regression / semantic tests that don't fit the flat matrix.
// ===========================================================================

Deno.test("failed transaction never registers a balance movement (net financial effect stays zero)", () => {
  const parsed = parseMomoMessage(failedTransactionMessage.raw);

  if (parsed === null) {
    throw new Error("Expected failed transaction message to parse");
  }

  // A failed transaction must preserve the attempted amount for visibility,
  // but must never contribute a real ledger debit: fee is forced to zero
  // and the transaction carries status "failed" rather than "success", so
  // downstream net-effect logic can treat it as a zero-sum event.
  assertEquals(parsed.status, "failed");
  assertEquals(parsed.fee_rwf, 0);
  assertEquals(parsed.amount_rwf, failedTransactionMessage.expected.amount_rwf);
});

Deno.test("parsing the same message twice is deterministic (duplicate-format regression)", () => {
  const first = parseMomoMessage(merchantPaymentMessage.raw);
  const second = parseMomoMessage(merchantPaymentMessage.raw);

  assertEquals(first, second);
});

Deno.test("regression: airtime payment is never swallowed by the generic merchant-payment parser", () => {
  const parsed = parseMomoMessage(airtimeRegressionMessage);

  if (parsed === null) {
    throw new Error("Expected airtime message to parse");
  }

  assertEquals(parsed.transaction_type, "airtime");
  assertEquals(parsed.metadata.parser_pattern, "airtime_payment");
  assertEquals(parsed.counterparty_name, "Airtime");
  assertNotEquals(parsed.transaction_type, "merchant_payment");
  assertNotEquals(parsed.metadata.parser_pattern, "merchant_payment");
});

Deno.test("regression: airtime precedence check does not depend on case", () => {
  const parsed = parseMomoMessage(airtimeMessage.raw.toLowerCase());

  if (parsed === null) {
    throw new Error("Expected lowercased airtime message to parse");
  }

  assertEquals(parsed.transaction_type, "airtime");
});

Deno.test("occurred_at converts MTN local date/time into a Rwanda UTC+02:00 offset representation", () => {
  const parsed = parseMomoMessage(sendMoneyMessage.raw);

  if (parsed === null) {
    throw new Error("Expected send money message to parse");
  }

  assertEquals(parsed.occurred_at, "2026-08-18T10:20:09+02:00");
  assertEquals(
    new Date(parsed.occurred_at).toISOString(),
    "2026-08-18T08:20:09.000Z",
  );
});

// --- Wordings MTN introduced later. Structure from real messages; every name,
// number and amount below is made up. ---

const RECEIVED_ON_ACCOUNT =
  "You have received 7500 RWF from TEST SENDER (*********901) on your mobile money account at 2026-12-18 10:37:10. Message from sender: . Your new balance:7675 RWF. Financial Transaction Id: 29945559123.";

Deno.test("money received on your mobile money account is recorded as money in", () => {
  const parsed = parseMomoMessage(RECEIVED_ON_ACCOUNT)!;
  assertEquals(parsed.transaction_type, "money_received");
  assertEquals(parsed.direction, "in");
  assertEquals(parsed.amount_rwf, 7500);
  assertEquals(parsed.balance_after_rwf, 7675);
  assertEquals(parsed.external_transaction_id, "29945559123");
  assertEquals(parsed.counterparty_name, "TEST SENDER");
  assertEquals(parsed.counterparty_reference, "*********901");
  assertEquals(parsed.occurred_at, "2026-12-18T10:37:10+02:00");
});

Deno.test("money received on account: the number in brackets may be missing", () => {
  const parsed = parseMomoMessage(
    RECEIVED_ON_ACCOUNT.replace(" (*********901)", ""),
  )!;
  assertEquals(parsed.counterparty_name, "TEST SENDER");
  assertEquals(parsed.counterparty_reference, null);
  assertEquals(parsed.balance_after_rwf, 7675);
});

Deno.test("money received on account: the sender's own words cannot set the balance or the id", () => {
  const parsed = parseMomoMessage(
    RECEIVED_ON_ACCOUNT.replace(
      "Message from sender: .",
      "Message from sender: Your new balance:999999 RWF. Financial Transaction Id: 1. TxId: 2.",
    ),
  )!;
  assertEquals(parsed.balance_after_rwf, 7675);
  assertEquals(parsed.external_transaction_id, "29945559123");
});

const OTHER_NETWORK =
  "TransactionId: 29945559124 Your payment of 5000 RWF to TEST RECEIVER at Airtel with token and ET Id: SUCCESSFUL at 2026-12-18T10:37:10.123+02:00.Fee: 100 RWF. Balance 2575 RWF.";

Deno.test("payment to another network keeps the receiver, the fee and the balance", () => {
  const parsed = parseMomoMessage(OTHER_NETWORK)!;
  assertEquals(parsed.transaction_type, "send_money");
  assertEquals(parsed.direction, "out");
  assertEquals(parsed.status, "success");
  assertEquals(parsed.amount_rwf, 5000);
  assertEquals(parsed.fee_rwf, 100);
  assertEquals(parsed.balance_after_rwf, 2575);
  assertEquals(parsed.external_transaction_id, "29945559124");
  assertEquals(parsed.counterparty_name, "TEST RECEIVER");
  assertEquals(parsed.metadata.institution, "Airtel");
  assertEquals(parsed.occurred_at, "2026-12-18T10:37:10+02:00");
});

Deno.test("payment to another network: the additional fee is added to the fee", () => {
  const parsed = parseMomoMessage(
    OTHER_NETWORK.replace(
      "Fee: 100 RWF.",
      "Fee:100 RWF, Additional Fee: 20 RWF for SMS and USSD.",
    ),
  )!;
  assertEquals(parsed.fee_rwf, 120);
  assertEquals(parsed.balance_after_rwf, 2575);
});

Deno.test("payment to another network: no institution is only a name", () => {
  const parsed = parseMomoMessage(OTHER_NETWORK.replace(" at Airtel", ""))!;
  assertEquals(parsed.counterparty_name, "TEST RECEIVER");
  assertEquals("institution" in parsed.metadata, false);
});

Deno.test("payment to another network that FAILED is never money spent", () => {
  const parsed = parseMomoMessage(
    OTHER_NETWORK.replace("SUCCESSFUL", "FAILED"),
  )!;
  assertEquals(parsed.status, "failed");
  assertEquals(parsed.fee_rwf, 0);
});

Deno.test("payment to another network with an unknown result is left for review", () => {
  assertEquals(
    parseMomoMessage(OTHER_NETWORK.replace("SUCCESSFUL", "PENDING")),
    null,
  );
});

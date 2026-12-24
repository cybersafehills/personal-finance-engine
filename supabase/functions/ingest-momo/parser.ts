import type { ParsedTransaction } from "./types.ts";
import {
  extractBalance,
  extractFee,
  extractTransactionId,
  normalizeMessage,
  parseNumber,
  parseOccurredAt,
} from "./parser-utils.ts";
import {
  extractUtilityTokenDetails,
  redactTokenFromLabel,
} from "./utility-token.ts";

/**
 * Deterministic MTN Rwanda Mobile Money SMS parser.
 *
 * Pattern order matters: more specific patterns (e.g. airtime) must be
 * checked before generic fallbacks (e.g. the generic merchant/transaction
 * pattern) so that specific transaction types are never swallowed by a
 * broader pattern. See tests/parser_test.ts for a regression test that
 * pins this precedence.
 */
export function parseMomoMessage(
  rawMessage: string,
): ParsedTransaction | null {
  const message = normalizeMessage(rawMessage);

  // =========================================================
  // 1. FAILED TRANSACTION
  // =========================================================

  const failed = message.match(
    /transaction with amount\s+([\d,]+)\s+RWF.*?failed at\s+(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2}:\d{2})/i,
  );

  if (failed) {
    return {
      external_transaction_id: extractTransactionId(message),
      transaction_type: "other",
      direction: "out",
      status: "failed",
      amount_rwf: parseNumber(failed[1]) ?? 0,
      fee_rwf: 0,
      balance_after_rwf: extractBalance(message),
      counterparty_name: "MTN RWANDACELL LIMITED",
      counterparty_reference: null,
      occurred_at: parseOccurredAt(failed[2], failed[3]),
      metadata: {
        parser_pattern: "failed_transaction",
      },
    };
  }

  // =========================================================
  // 2. MONEY RECEIVED
  // =========================================================

  const received = message.match(
    /You have received\s+([\d,]+)\s+RWF\s+from\s+(.+?)\s+\(([^)]+)\)\s+at\s+(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2}:\d{2})/i,
  );

  if (received) {
    return {
      external_transaction_id: extractTransactionId(message),
      transaction_type: "money_received",
      direction: "in",
      status: "success",
      amount_rwf: parseNumber(received[1]) ?? 0,
      fee_rwf: 0,
      balance_after_rwf: extractBalance(message),
      counterparty_name: received[2].trim(),
      counterparty_reference: received[3].trim(),
      occurred_at: parseOccurredAt(received[4], received[5]),
      metadata: {
        parser_pattern: "money_received",
      },
    };
  }

  // =========================================================
  // 2b. MONEY RECEIVED, newer wording (seen since November 2026)
  //
  // Example:
  // You have received 7500 RWF from NAME (*********901) on your mobile money
  // account at 2026-12-18 10:37:10. Message from sender: ... Your new
  // balance:7675 RWF. Financial Transaction Id: 29945559123.
  //
  // The number in brackets is often left out. The sender writes the message
  // part, so the balance and id are read only from the last "Your new
  // balance", which MTN adds after it.
  // =========================================================

  const receivedOnAccount = message.match(
    /You have received\s+([\d,]+)\s+RWF\s+from\s+(.+?)\s*(?:\(([^)]*)\)\s*)?on your mobile money account at\s+(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2}:\d{2})/i,
  );

  if (receivedOnAccount) {
    const closing = message.match(
      /.*Your new balance\s*:\s*([\d,]+)\s*RWF\.?(?:\s*Financial Transaction Id\s*:\s*(\d+))?/i,
    );
    return {
      external_transaction_id: closing?.[2] ?? null,
      transaction_type: "money_received",
      direction: "in",
      status: "success",
      amount_rwf: parseNumber(receivedOnAccount[1]) ?? 0,
      fee_rwf: 0,
      balance_after_rwf: parseNumber(closing?.[1]),
      counterparty_name: receivedOnAccount[2].trim(),
      counterparty_reference: receivedOnAccount[3]?.trim() || null,
      occurred_at: parseOccurredAt(receivedOnAccount[4], receivedOnAccount[5]),
      metadata: {
        parser_pattern: "money_received_on_account",
      },
    };
  }

  // =========================================================
  // 3. SEND MONEY
  // =========================================================

  const transferred = message.match(
    /([\d,]+)\s+RWF\s+transferred to\s+(.+?)\s+\(([^)]+)\)\s+at\s+(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2}:\d{2})/i,
  );

  if (transferred) {
    return {
      external_transaction_id: extractTransactionId(message),
      transaction_type: "send_money",
      direction: "out",
      status: "success",
      amount_rwf: parseNumber(transferred[1]) ?? 0,
      fee_rwf: extractFee(message),
      balance_after_rwf: extractBalance(message),
      counterparty_name: transferred[2].trim(),
      counterparty_reference: transferred[3].trim(),
      occurred_at: parseOccurredAt(transferred[4], transferred[5]),
      metadata: {
        parser_pattern: "send_money",
      },
    };
  }

  // =========================================================
  // 3b. PAYMENT TO ANOTHER NETWORK OR A BANK
  //
  // Example:
  // TransactionId: 29945559124 Your payment of 5000 RWF to NAME at Airtel with
  // token and ET Id: SUCCESSFUL at 2026-12-18T10:37:10.123+02:00.Fee: 100 RWF,
  // Additional Fee: 20 RWF for SMS and USSD. Balance 2555 RWF.
  //
  // The same wording reports a payment that did NOT go through (FAILED), which
  // must never count as money spent. The additional fee is charged on top.
  // =========================================================

  const otherNetwork = message.match(
    /TransactionId\s*:\s*(\d+)\s+Your payment of\s+([\d,]+)\s+RWF\s+to\s+(.+?)\s+with token and ET Id\s*:\s*(SUCCESSFUL|FAILED)\s+at\s+(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}:\d{2})(?:\.\d+)?([+-]\d{2}:\d{2}|Z)?/i,
  );

  if (otherNetwork) {
    const failedPayment = otherNetwork[4].toUpperCase() === "FAILED";
    const additionalFee = parseNumber(
      message.match(/Additional Fee\s*:\s*([\d,]+)\s*RWF/i)?.[1],
    ) ?? 0;
    // "NAME at Airtel", "NAME at EQUITY BANK", or only a name.
    const [, name, institution] =
      otherNetwork[3].match(/^(.+)\s+at\s+(.+)$/i) ??
        [null, otherNetwork[3], null];
    return {
      external_transaction_id: otherNetwork[1],
      transaction_type: "send_money",
      direction: "out",
      status: failedPayment ? "failed" : "success",
      amount_rwf: parseNumber(otherNetwork[2]) ?? 0,
      fee_rwf: failedPayment ? 0 : extractFee(message) + additionalFee,
      balance_after_rwf: extractBalance(message),
      counterparty_name: name.trim(),
      counterparty_reference: null,
      occurred_at: otherNetwork[7]
        ? `${otherNetwork[5]}T${otherNetwork[6]}${otherNetwork[7]}`
        : parseOccurredAt(otherNetwork[5], otherNetwork[6]),
      metadata: {
        parser_pattern: "other_network_payment",
        ...(institution ? { institution: institution.trim() } : {}),
      },
    };
  }

  // =========================================================
  // 4. AIRTIME
  //
  // Specific parser must run before the generic merchant parser.
  // Example:
  // Your payment of 100 RWF to Airtime with token ...
  // was completed at ...
  // =========================================================

  const airtimePayment = message.match(
    /Your payment of\s+([\d,]+)\s+RWF\s+to\s+Airtime\b.*?was completed at\s+(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2}:\d{2})/i,
  );

  if (airtimePayment) {
    return {
      external_transaction_id: extractTransactionId(message),
      transaction_type: "airtime",
      direction: "out",
      status: "success",
      amount_rwf: parseNumber(airtimePayment[1]) ?? 0,
      fee_rwf: extractFee(message),
      balance_after_rwf: extractBalance(message),
      counterparty_name: "Airtime",
      counterparty_reference: null,
      occurred_at: parseOccurredAt(airtimePayment[2], airtimePayment[3]),
      metadata: {
        parser_pattern: "airtime_payment",
      },
    };
  }

  // =========================================================
  // 5. NORMAL MERCHANT PAYMENT
  //
  // Example:
  // Your payment of 4,000 RWF to KMLVIO CENTER AND MILK
  // ZONE SHOP 093011 was completed at ...
  // =========================================================

  const merchantPayment = message.match(
    /Your payment of\s+([\d,]+)\s+RWF\s+to\s+(.+?)\s+was completed at\s+(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2}:\d{2})/i,
  );

  if (merchantPayment) {
    // A utility token ("... with token 1234-5678-...") is a bearer value. It is
    // stripped from the label BEFORE the reference is derived (a bare 20-digit
    // token would otherwise be taken as the reference) so it can never reach
    // counterparty_name / counterparty_reference / metadata / any display field.
    // It travels separately in `sensitive` for encrypted storage. See
    // utility-token.ts for the (synthetic-fixture-only) format assumptions.
    const details = extractUtilityTokenDetails(message);
    const merchantRaw = details.tokenMentioned
      ? redactTokenFromLabel(merchantPayment[2].trim())
      : merchantPayment[2].trim();

    const referenceMatch = merchantRaw.match(/\s([0-9]{5,})$/);

    const reference = referenceMatch?.[1] ?? null;

    const merchantName = reference
      ? merchantRaw.replace(/\s+[0-9]{5,}$/, "").trim()
      : merchantRaw;

    return {
      external_transaction_id: extractTransactionId(message),
      transaction_type: "merchant_payment",
      direction: "out",
      status: "success",
      amount_rwf: parseNumber(merchantPayment[1]) ?? 0,
      fee_rwf: extractFee(message),
      balance_after_rwf: extractBalance(message),
      counterparty_name: merchantName,
      counterparty_reference: reference,
      occurred_at: parseOccurredAt(merchantPayment[3], merchantPayment[4]),
      metadata: {
        parser_pattern: "merchant_payment",
        // Non-sensitive facts only - never the token itself.
        ...(details.tokenMentioned ? { utility_token_present: true } : {}),
        ...(details.kwh ? { kwh: details.kwh } : {}),
      },
      ...(details.token ? { sensitive: { utility_token: details.token } } : {}),
    };
  }

  // =========================================================
  // 6. GENERIC SUCCESSFUL TRANSACTION
  //
  // Example:
  // A transaction of 11520 RWF by Yego Innovision Ltd
  // was completed at ...
  // =========================================================

  const genericTransaction = message.match(
    /A transaction of\s+([\d,]+)\s+RWF\s+by\s+(.+?)\s+was completed at\s+(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2}:\d{2})/i,
  );

  if (genericTransaction) {
    return {
      external_transaction_id: extractTransactionId(message),
      transaction_type: "merchant_payment",
      direction: "out",
      status: "success",
      amount_rwf: parseNumber(genericTransaction[1]) ?? 0,
      fee_rwf: extractFee(message),
      balance_after_rwf: extractBalance(message),
      counterparty_name: genericTransaction[2].trim(),
      counterparty_reference: null,
      occurred_at: parseOccurredAt(
        genericTransaction[3],
        genericTransaction[4],
      ),
      metadata: {
        parser_pattern: "generic_transaction",
      },
    };
  }

  return null;
}

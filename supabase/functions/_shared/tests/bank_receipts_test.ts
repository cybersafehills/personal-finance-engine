// Bank of Kigali's receipts and alerts, from the text to the wallet and to one
// single transaction.

import { assertEquals } from "jsr:@std/assert@1";
import { cluesOf } from "../message-reader/fields.ts";
import { readFinancialMessage } from "../message-reader/read.ts";
import { receiptOf } from "../message-reader/receipt.ts";
import { ownerOfSender, senderKey } from "../message-reader/sender.ts";
import {
  chooseWallet,
  type WalletCandidate,
} from "../message-reader/wallet.ts";
import { detectProvider } from "../providers.ts";
import { type Recorded, sameMovement } from "../same-movement.ts";
import bkCases from "./bk-cases.json" with { type: "json" };

const { received_at, cases } = bkCases;
const BK = ownerOfSender(senderKey("BKeBANK"));
const LATE = "2027-01-20T10:00:00Z";
const read = (message: string, sender: typeof BK = null, at = received_at) => {
  const r = readFinancialMessage(message, at, undefined, sender);
  return r.ok && r.parsed.status === "success" ? r.parsed : null;
};

Deno.test("bk: every wording, with and without the sender's name, on time or late", () => {
  for (const { id, message, expect } of cases) {
    for (const sender of [null, BK]) {
      for (const at of [received_at, LATE]) {
        const p = read(message, sender, at);
        if (!expect) {
          assertEquals(p, null, id);
          continue;
        }
        assertEquals(
          detectProvider(message, sender)?.providerKey,
          "bank_sms",
          id,
        );
        assertEquals({
          direction: p?.direction,
          amount: p?.amount_rwf,
          fee: p?.fee_rwf,
          balance: p?.balance_after_rwf,
          id: p?.external_transaction_id,
          at: p?.occurred_at,
          own: p && cluesOf(message, p).account?.slice(-4),
        }, {
          direction: expect.direction,
          amount: expect.amount,
          fee: expect.fee,
          balance: expect.balance,
          id: `BANK_OF_KIGALI:${expect.id}`,
          at: expect.at,
          own: expect.own_ending,
        }, id);
        if ("party" in expect) {
          assertEquals(p?.counterparty_name, expect.party, id);
          assertEquals(p?.counterparty_reference, expect.other, id);
        }
      }
    }
  }
});

const wallet = (over: Partial<WalletCandidate>): WalletCandidate => ({
  id: "momo",
  workspaceId: "ws",
  provider: "mtn_momo",
  currency: "RWF",
  isActive: true,
  archivedAt: null,
  ownerUserId: "user",
  names: ["MoMo"],
  maskedIdentifier: null,
  ...over,
});
const momo = wallet({});
const bank = (id: string, names: string[], maskedIdentifier: string | null) =>
  wallet({ id, provider: "bank", names, maskedIdentifier });

Deno.test("bk: a phone connected to MoMo files each message in the right BK wallet", () => {
  const spending = bank("spending", ["BK"], "7341");
  const savings = bank("savings", ["Bank of Kigali savings"], "9988");
  const equity = bank("equity", ["Equity Bank"], null);
  for (const { id, message, expect } of cases) {
    if (!expect) continue;
    for (const sender of [null, BK]) {
      const r = readFinancialMessage(message, received_at, undefined, sender);
      if (!r.ok) throw new Error(id);
      const clues = cluesOf(message, r.parsed);
      assertEquals(
        chooseWallet(momo, [savings, equity, spending], r.owner, clues),
        { ok: true, walletId: "spending", rerouted: true },
        id,
      );
      // One BK wallet without its number, beside another bank's.
      assertEquals(
        chooseWallet(
          momo,
          [equity, bank("only", ["BK"], null)],
          r.owner,
          clues,
        ),
        { ok: true, walletId: "only", rerouted: true },
        id,
      );
      // No BK wallet at all: never in MoMo, never in another bank's.
      assertEquals(chooseWallet(momo, [equity], r.owner, clues).ok, false, id);
    }
  }
});

Deno.test("receipt: the fields say which way, and only when they can", () => {
  const receipt = (credited: string, debited: string, charge = "") =>
    receiptOf(
      `TRANSFER - EKASH Sender KEZA DIVINE Beneficiary: MUGISHA ERIC Credited account: ${credited} Debited account: ${debited} Amount: RWF 10,000 ${charge} Event #: FT263400000Status: COMPLETED`,
    );
  const reached = receipt("000123456787341", "250780111222")!;
  assertEquals(
    [reached.direction, reached.own, reached.other, reached.party.name],
    ["in", "000123456787341", "250780111222", "KEZA DIVINE"],
  );
  assertEquals(
    receipt("0780111222", "100000007341", "Transaction Charge: RWF 20")!
      .direction,
    "out",
  );
  assertEquals(receipt("100000009988", "100000007341")!.direction, null);
  assertEquals(receipt("0780111222", "0780333444")!.direction, null);
  assertEquals(
    receiptOf("Dear KEZA, your account ****7341 has been debited RWF 500."),
    null,
  );
});

Deno.test("card alerts are not taken for the account's own", () => {
  assertEquals(senderKey("BKCardalert"), null);
  assertEquals(senderKey("BK Cards"), null);
});

Deno.test("i&m: an account line with its charge is read, and only from its sender", () => {
  const line = (way: string, charge: string) =>
    `KEZA DIVINE ac 40***526 ${way} by 2,300.00 RWF on 08-12-26 ${charge}Ref:MB TRANSFER Bal= 17,650.00 RWF`;
  const im = ownerOfSender(senderKey("IMBank RW"));
  const out = read(line("DR", "SMS CHRG 50 "), im)!;
  assertEquals(
    [out.direction, out.amount_rwf, out.fee_rwf, out.balance_after_rwf],
    ["out", 2300, 50, 17650],
  );
  assertEquals(cluesOf(line("DR", ""), out).account, "40***526");
  assertEquals(
    detectProvider(line("DR", "SMS CHRG 50 "), im)?.providerKey,
    "bank_sms",
  );
  assertEquals(read(line("DR", "SMS CHRG 50 ")), null);
  // Money in with a charge taken from it: not certain which one is the amount.
  assertEquals(read(line("CR", "SMS CHRG 50 "), im), null);
});

const RECEIPT = "BANK_OF_KIGALI:FTCM26341QWRT";
const recorded = (over: Partial<Recorded> = {}): Recorded => ({
  id: "first",
  externalId: "BANK_OF_KIGALI:FT26341ABCD",
  balanceAfter: 61450,
  fingerprint: "fp-first",
  occurredAt: "2026-12-07T14:26:00Z",
  timeFrom: "message",
  ...over,
});
const second = (
  id: string | null,
  balance: number | null,
  at = "2026-12-07T16:27:00+02:00",
  from = "message",
) => ({
  external_transaction_id: id,
  balance_after_rwf: balance,
  occurred_at: at,
  metadata: { occurred_at_from: from },
});
const FIRST = { certain: true as const, id: "first" };

Deno.test("same movement: a receipt and an alert that leave the same balance are one", () => {
  assertEquals(sameMovement(second(RECEIPT, 61450), [recorded()]), FIRST);
});

Deno.test("same movement: two payments of the same amount stay two", () => {
  assertEquals(sameMovement(second(RECEIPT, 42950), [recorded()]), null);
  // One system, two references, even back at the same balance.
  assertEquals(
    sameMovement(second(RECEIPT, 61450), [
      recorded({ externalId: "BANK_OF_KIGALI:FTCM26341AAAA" }),
    ]),
    null,
  );
  assertEquals(
    sameMovement(second(null, null), [recorded({ balanceAfter: null })]),
    null,
  );
  // Both give the minute, hours apart.
  assertEquals(
    sameMovement(second(RECEIPT, 61450, "2026-12-07T19:27:00+02:00"), [
      recorded(),
    ]),
    null,
  );
});

Deno.test("same movement: a notice without a time belongs to its day", () => {
  const late = (at: string, from: string) =>
    sameMovement(second(RECEIPT, 61450, at, from), [recorded()]);
  // The same evening, then the next morning (dated the day before, at noon).
  assertEquals(late("2026-12-07T21:00:00+02:00", "received"), FIRST);
  assertEquals(late("2026-12-07T12:00:00+02:00", "message_day"), FIRST);
  assertEquals(late("2026-12-08T12:00:00+02:00", "message_day"), null);
});

Deno.test("same movement: one balance missing", () => {
  // Two systems, two references: one payment told twice.
  assertEquals(sameMovement(second(RECEIPT, null), [recorded()]), FIRST);
  // No reference to go by: both are kept, marked as a possible repeat.
  assertEquals(sameMovement(second(null, null), [recorded()]), {
    certain: false,
    fingerprint: "fp-first",
  });
});

Deno.test("same movement: equal payments minutes apart, one message each, are both kept", () => {
  const POSSIBLE = { certain: false as const, fingerprint: "fp-first" };
  const at = (time: string) => `2026-12-07T${time}:00+02:00`;
  // The first was at 16:26.
  assertEquals(
    sameMovement(second(RECEIPT, null, at("16:29")), [recorded()]),
    FIRST,
  );
  assertEquals(
    sameMovement(second(RECEIPT, null, at("16:30")), [recorded()]),
    POSSIBLE,
  );
  // The receipt first, then the alert of the next payment.
  assertEquals(
    sameMovement(second("BANK_OF_KIGALI:FT26341ZZZZ", 42950, at("16:35")), [
      recorded({ externalId: RECEIPT, balanceAfter: null }),
    ]),
    POSSIBLE,
  );
  // Without its own minute, a message is dated when it came: that proves nothing.
  assertEquals(
    sameMovement(second(RECEIPT, null, at("16:35"), "received"), [recorded()]),
    FIRST,
  );
});

Deno.test("same movement: messages that print the minute are not joined hours apart", () => {
  const text = (ref: string, at: string) =>
    `Dear KEZA DIVINE, your account ********7341 has been debited RWF18,500. Ref: ${ref} on 07-12-2026 ${at}:10. Txn Description: Transfer. Txn Charge: RWF150. Notification Charge: RWF0. Available Balance: RWF61,450. For inquiries call BK: 250780000000.`;
  const at = (hour: string) => `2026-12-07T${hour}:00+02:00`;
  const first = read(text("FT26341ABCD", "09:10"), BK, at("09:11"))!;
  const next = read(text("FTCM26341QWRT", "16:27"), BK, at("16:28"))!;
  assertEquals(first.metadata.occurred_at_from, "message");
  assertEquals(
    sameMovement(next, [recorded({
      externalId: first.external_transaction_id,
      occurredAt: first.occurred_at,
      timeFrom: String(first.metadata.occurred_at_from),
    })]),
    null,
  );
});

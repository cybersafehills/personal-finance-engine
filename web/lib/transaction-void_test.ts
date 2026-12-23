import { assertEquals, assertNotEquals } from "jsr:@std/assert@1";
import {
  correctionDraft,
  minorToAmountText,
  voidErrorMessage,
  voidReasonLabel,
} from "./transaction-void-rules.ts";

const row = {
  account_id: "a1",
  transaction_type: "merchant_payment",
  direction: "out",
  currency: "RWF",
  amount_rwf: 50000,
  fee_rwf: 250,
  occurred_at: "2026-12-20T10:15:00Z",
  counterparty_name: "Shop",
  category: "Food",
  notes: null,
};

Deno.test("the correction form starts from what was voided", () => {
  assertEquals(correctionDraft(row), {
    accountId: "a1",
    transactionType: "merchant_payment",
    direction: "out",
    amountText: "50000",
    feeText: "250",
    occurredAt: "2026-12-20T10:15:00Z",
    counterpartyName: "Shop",
    category: "Food",
    notes: "",
  });
});

Deno.test("types from automatic recording map to the form's own types", () => {
  assertEquals(correctionDraft({ ...row, transaction_type: "transfer_in", direction: "in" }).transactionType, "money_received");
  assertEquals(correctionDraft({ ...row, transaction_type: "loan" }).transactionType, "other");
});

Deno.test("money in carries no fee, and cents stay exact", () => {
  assertEquals(correctionDraft({ ...row, direction: "in" }).feeText, "");
  assertEquals(minorToAmountText(1250, "EUR"), "12.50");
  assertEquals(minorToAmountText(5, "USD"), "0.05");
});

Deno.test("each refusal has its own plain sentence", () => {
  const generic = voidErrorMessage(undefined);
  for (const code of ["linked_to_payment", "linked_to_bill", "already_merged", "transaction_not_found"]) {
    assertNotEquals(voidErrorMessage(`ERROR: ${code}`), generic);
  }
  assertEquals(voidReasonLabel("entered_twice"), "It is here twice");
});

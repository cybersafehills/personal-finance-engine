import { assertEquals } from "jsr:@std/assert@1";
import {
  excludeLinkedTransfers,
  linkedTransferIdSet,
} from "./transfer-exclusion.ts";

Deno.test("linkedTransferIdSet collects both legs", () => {
  const s = linkedTransferIdSet([
    { out_transaction_id: "a", in_transaction_id: "b" },
    { out_transaction_id: "c", in_transaction_id: "d" },
  ]);
  assertEquals([...s].sort(), ["a", "b", "c", "d"]);
});

Deno.test("excludeLinkedTransfers drops linked legs only, keeps order", () => {
  const rows = ["a", "x", "b", "y"].map((id) => ({
    id,
    principal_effect_rwf: -500,
    fee_effect_rwf: 0,
  }));
  const out = excludeLinkedTransfers(rows, new Set(["a", "b"]));
  assertEquals(out.map((r) => r.id), ["x", "y"]);
  assertEquals(excludeLinkedTransfers(rows, new Set()).length, 4);
});

Deno.test("OL-IOS-028: the fee of a move stays as spending, the money does not", () => {
  const rows = [
    { id: "out", direction: "out", principal_effect_rwf: -5000, fee_effect_rwf: -100 },
    { id: "in", direction: "in", principal_effect_rwf: 5000, fee_effect_rwf: -100 },
  ];
  assertEquals(excludeLinkedTransfers(rows, new Set(["out", "in"])), [
    { id: "out", direction: "out", principal_effect_rwf: 0, fee_effect_rwf: -100 },
  ]);
  // Queries that only read money out carry no direction.
  assertEquals(
    excludeLinkedTransfers(
      [{ id: "out", principal_effect_rwf: -5000, fee_effect_rwf: -100 }],
      new Set(["out"]),
    ).map((r) => r.principal_effect_rwf + r.fee_effect_rwf),
    [-100],
  );
  // A fee read as the text "0" is still no fee.
  assertEquals(
    excludeLinkedTransfers(
      [{ id: "out", principal_effect_rwf: "-5000", fee_effect_rwf: "0" }],
      new Set(["out"]),
    ),
    [],
  );
});

import { assert, assertEquals } from "jsr:@std/assert@1";
import { BANKS } from "../message-reader/identity.ts";
import { ownerOfSender, senderKey } from "../message-reader/sender.ts";
import { detectProvider } from "../providers.ts";
import { readFinancialMessage } from "../message-reader/read.ts";

const AT = "2026-12-20T15:00:00+02:00";

Deno.test("sender: names as phones show them", () => {
  const cases: [string, string | null][] = [
    ["BKeBANK", "bank_of_kigali"],
    ["EQUITYBANK", "equity"],
    ["I&M BANK", "im_bank"],
    ["Bank of Kigali", "bank_of_kigali"],
    ["KCB-Bank", "kcb"],
    ["GTBank", "gt_bank"],
    ["UMWALIMU SACCO", "umwalimu"],
    ["M-Money", "mtn_momo"],
    ["AirtelMoney", "airtel_money"],
    // People, and names that only start like a bank's.
    ["Equity Jean", null],
    ["BKTRANS", null],
    ["Jean Test", null],
    ["+250788000000", null],
    ["", null],
    // Also the names airtime and offers come from.
    ["MTN", null],
    ["Airtel", null],
  ];
  for (const [name, key] of cases) assertEquals(senderKey(name), key, name);
  for (const [key] of BANKS) assertEquals(ownerOfSender(key)?.institution, key);
  assertEquals(ownerOfSender("Jean Test"), null);
});

Deno.test("sender: a bank's 'you have received' is not MTN's", () => {
  const message =
    "You have received 9,000 RWF from TEST SENDER (*********123) on your account ****1111 at 2026-12-20 10:20:09. Balance: 12,000 RWF. Ref AB1234567";
  const r = readFinancialMessage(
    message,
    AT,
    undefined,
    ownerOfSender("equity"),
  );
  assertEquals(r.ok && r.source, "bank_sms");
  assertEquals(r.ok && r.parsed.amount_rwf, 9000);
});

Deno.test("sender: earns no more than the same name typed as a heading", async () => {
  const load = async (name: string) =>
    JSON.parse(
      await Deno.readTextFile(new URL(`./${name}.json`, import.meta.url)),
    );
  const messages: string[] = (await load("unseen-bank-cases")).cases
    .map((c: { message: string }) => c.message);
  const recorded = (message: string, sender: string | null) => {
    const owner = ownerOfSender(sender);
    if (!detectProvider(message, owner)) return false;
    const r = readFinancialMessage(message, AT, undefined, owner);
    return r.ok && r.parsed.status === "success";
  };
  for (
    const [key, heading] of [
      ["mtn_momo", "MTN MoMo: "],
      ["airtel_money", "Airtel Money: "],
      ["equity", "Equity Bank: "],
    ]
  ) {
    for (const message of messages) {
      if (!recorded(message, key)) continue;
      assert(
        recorded(message, null) || recorded(heading + message, null),
        `${key}: ${message}`,
      );
    }
  }
});

Deno.test("sender: a text that opens as another provider is not believed", () => {
  const message =
    "BPR: You have sent RWF 5,000 to TEST PERSON. Fee RWF 100. Balance RWF 8,000. Ref AB1234567";
  assertEquals(
    readFinancialMessage(message, AT, undefined, ownerOfSender("equity")).ok,
    false,
  );
  assertEquals(
    readFinancialMessage(message, AT, undefined, ownerOfSender("bpr")).ok,
    true,
  );
});

Deno.test("sender: it says who is speaking, not that a payment happened", async () => {
  const { received_at, cases } = JSON.parse(
    await Deno.readTextFile(
      new URL("./unseen-bank-cases.json", import.meta.url),
    ),
  );
  for (const { id, message, expect } of cases) {
    if (expect) continue;
    const r = readFinancialMessage(
      message,
      received_at,
      undefined,
      ownerOfSender("equity"),
    );
    assertEquals(r.ok && r.parsed.status === "success", false, id);
  }
  const bare = "You have received RWF 50,000 from TEST PERSON.";
  assertEquals(
    readFinancialMessage(bare, AT, undefined, ownerOfSender("equity")).ok,
    false,
  );
});

import { assert, assertEquals } from "jsr:@std/assert@1";
import { identifyOwner } from "../message-reader/identity.ts";
import {
  accountsShown,
  cluesOf,
  NO_CLUES,
  ownAccountDigits,
  ownEnding,
} from "../message-reader/fields.ts";
import { readFinancialMessage } from "../message-reader/read.ts";
import {
  chooseWallet,
  type WalletCandidate,
} from "../message-reader/wallet.ts";
// Every message, person, number and reference in the corpus is invented. The
// wordings are guesses at how providers write: they prove that the reader
// refuses rather than guesses, not that it knows a provider's real wording.
import corpus from "./message-reader-cases.json" with { type: "json" };

type Expected = {
  direction: string;
  status: string;
  amount: number;
  fee: number;
  balance: number | null;
};
type Case = {
  id: string;
  message: string;
  received_at: string;
  owner: string | null;
  institution: string | null;
  expect: Expected | null;
};
const cases = corpus.cases as unknown as Case[];

Deno.test("reader: never a wrong provider and never wrong money, on the whole corpus", () => {
  const wrong: string[] = [];
  for (const c of cases) {
    const owner = identifyOwner(c.message);
    if (
      owner &&
      (owner.provider !== c.owner ||
        (c.institution && owner.institution !== c.institution))
    ) wrong.push(`${c.id}: provider ${owner.provider}`);
    const r = readFinancialMessage(c.message, c.received_at);
    if (!r.ok) continue;
    if (!c.expect) {
      wrong.push(`${c.id}: recorded, should be left unread`);
      continue;
    }
    const got = [
      r.parsed.direction,
      r.parsed.status,
      r.parsed.amount_rwf,
      r.parsed.fee_rwf,
      r.parsed.balance_after_rwf,
    ];
    const want = [
      c.expect.direction,
      c.expect.status,
      c.expect.amount,
      c.expect.fee,
      c.expect.balance,
    ];
    if (JSON.stringify(got) !== JSON.stringify(want)) {
      wrong.push(
        `${c.id}: ${JSON.stringify(got)}, not ${JSON.stringify(want)}`,
      );
    }
  }
  assertEquals(wrong, []);
});

Deno.test("reader: still reads over half of a corpus written to defeat it", () => {
  const readable = cases.filter((c) => c.expect);
  const read = readable.filter((c) =>
    readFinancialMessage(c.message, c.received_at).ok
  );
  assert(
    read.length / readable.length >= 0.5,
    `read ${read.length} of ${readable.length}`,
  );
});

const AT = "2026-12-20T08:00:00.000Z";
const reason = (message: string) => {
  const r = readFinancialMessage(message, AT);
  return r.ok ? "read" : r.reason;
};

Deno.test("reader: a provider named by someone else is not the author", () => {
  assertEquals(identifyOwner("I will pay you 5,000 RWF at Equity Bank"), null);
  assertEquals(
    identifyOwner(
      "Airtel Money: You have sent RWF 6,000 to MTN number 0780000415. Fee RWF 150. Balance RWF 10,205.",
    )?.provider,
    "airtel_money",
  );
});

Deno.test("reader: money in without the provider's evidence is not believed", () => {
  assertEquals(
    reason("Airtel Money: You have received RWF 50,000 from TEST SENDER."),
    "too_little_evidence",
  );
});

Deno.test("reader: a balance below zero is unknown, never a positive number", () => {
  const r = readFinancialMessage(
    "Airtel Money: You have sent RWF 1,000 to TEST PERSON. Fee RWF 20. Balance: -500 RWF. TID 90000000001",
    AT,
  );
  assert(r.ok);
  assertEquals(r.parsed.balance_after_rwf, null);
});

Deno.test("reader: Airtel and bank ids cannot collide with MTN ids in a Space", () => {
  const r = readFinancialMessage(
    "Airtel Money: You have sent RWF 1,000 to TEST PERSON. Fee RWF 20. Balance: RWF 500. TID 90000000001",
    AT,
  );
  assert(r.ok);
  assertEquals(r.source, "airtel_money");
  assertEquals(r.parsed.external_transaction_id, "AIRTEL:90000000001");
});

Deno.test("reader: a fee in a stranger's note is not the provider's fee", () => {
  const r = readFinancialMessage(
    "Y'ello, you have received 5,000 RWF from TEST SENDER at 2026-12-20 10:00:00. Message from sender: Fee: 900 RWF. Balance: 6,000 RWF. Transaction Id: 90000000002",
    AT,
  );
  if (r.ok) assertEquals(r.parsed.fee_rwf, 0);
});

Deno.test("reader: the person's own account, not the other person's", () => {
  assertEquals(
    ownAccountDigits("KCB: RWF 5 sent from your account ****2290 to X")
      ?.slice(-4),
    "2290",
  );
  assertEquals(
    ownAccountDigits("KCB: Cash deposit RWF 5 to A/C 44XXXX8815 by self"),
    null,
  );
});

// ----------------------------------------------------------------- wallets

function wallet(over: Partial<WalletCandidate>): WalletCandidate {
  return {
    id: "w",
    workspaceId: "ws-1",
    provider: "mtn_momo",
    currency: "RWF",
    isActive: true,
    archivedAt: null,
    ownerUserId: "u-1",
    names: [],
    maskedIdentifier: null,
    ...over,
  };
}
const MTN = { provider: "mtn_momo", institution: null } as const;
const AIRTEL = { provider: "airtel_money", institution: null } as const;
const EQUITY = { provider: "bank_sms", institution: "equity" } as const;
const account = (shown: string) => ({ ...NO_CLUES, account: shown });
const mtnWallet = wallet({ id: "mtn" });

Deno.test("wallet: the connected wallet takes its own provider's messages", () => {
  assertEquals(chooseWallet(mtnWallet, [], MTN), {
    ok: true,
    walletId: "mtn",
    rerouted: false,
  });
});

Deno.test("wallet: an Airtel message never lands in the MTN wallet", () => {
  assertEquals(chooseWallet(mtnWallet, [], AIRTEL), {
    ok: false,
    reason: "NO_MATCHING_WALLET",
  });
  const airtel = wallet({ id: "airtel", provider: "airtel_money" });
  assertEquals(chooseWallet(mtnWallet, [airtel], AIRTEL), {
    ok: true,
    walletId: "airtel",
    rerouted: true,
  });
});

Deno.test("wallet: never another person's, another Space's, or a retired one", () => {
  for (
    const over of [
      { ownerUserId: "u-2" },
      { ownerUserId: null },
      { workspaceId: "ws-2" },
      { isActive: false },
      { archivedAt: AT },
    ]
  ) {
    const other = wallet({ id: "a", provider: "airtel_money", ...over });
    assertEquals(chooseWallet(mtnWallet, [other], AIRTEL).ok, false);
  }
});

Deno.test("wallet: two that fit are never chosen between", () => {
  const two = ["a", "b"].map((id) => wallet({ id, provider: "airtel_money" }));
  assertEquals(chooseWallet(mtnWallet, two, AIRTEL), {
    ok: false,
    reason: "SEVERAL_MATCHING_WALLETS",
  });
});

Deno.test("wallet: banks are told apart by name, then by account number", () => {
  const bk = wallet({ id: "bk", provider: "bank", names: ["BK salary"] });
  const equity = wallet({
    id: "eq",
    provider: "bank",
    names: ["Equity"],
    maskedIdentifier: "•••• 0118",
  });
  assertEquals(
    chooseWallet(mtnWallet, [bk, equity], EQUITY, account("4002***0118")),
    {
      ok: true,
      walletId: "eq",
      rerouted: true,
    },
  );
  assertEquals(chooseWallet(mtnWallet, [bk], EQUITY).ok, false);
  assertEquals(
    chooseWallet(mtnWallet, [equity], EQUITY, account("4002***9999")).ok,
    false,
  );
});

Deno.test("wallet: francs never land in a bank account of another currency", () => {
  const dollars = wallet({ id: "usd", provider: "bank", currency: "USD" });
  const francs = wallet({ id: "rwf", provider: "bank" });
  assertEquals(chooseWallet(mtnWallet, [dollars], EQUITY).ok, false);
  assertEquals(chooseWallet(mtnWallet, [dollars, francs], EQUITY), {
    ok: true,
    walletId: "rwf",
    rerouted: true,
  });
});

Deno.test("wallet: a bank that does not say which one it is needs the account number", () => {
  const unnamed = { provider: "bank_sms", institution: null } as const;
  const bk = wallet({
    id: "bk",
    provider: "bank",
    names: ["BK"],
    maskedIdentifier: "•••• 0118",
  });
  const equity = wallet({ id: "eq", provider: "bank", names: ["Equity"] });
  assertEquals(
    chooseWallet(mtnWallet, [bk, equity], unnamed, account("1000****0118")),
    {
      ok: true,
      walletId: "bk",
      rerouted: true,
    },
  );
  // One bank wallet and no number: the person is asked, never guessed for.
  assertEquals(chooseWallet(mtnWallet, [equity], unnamed), {
    ok: false,
    reason: "SEVERAL_MATCHING_WALLETS",
  });
  for (const others of [[], [bk]]) {
    assertEquals(
      chooseWallet(mtnWallet, others, unnamed, account("1000****9999")),
      {
        ok: false,
        reason: "NO_MATCHING_WALLET",
      },
    );
  }
});

Deno.test("wallet: a wallet with no provider said keeps taking MTN only", () => {
  for (const provider of [null, "other"]) {
    const unsaid = wallet({ id: "x", provider });
    assertEquals(chooseWallet(unsaid, [], MTN).ok, true);
    assertEquals(chooseWallet(unsaid, [], AIRTEL).ok, false);
  }
});

Deno.test("reader: a declined payment in French or Kinyarwanda is never money spent", () => {
  for (
    const raw of [
      "Ecobank : votre paiement de 38 000 RWF chez KIGALI SHOP le 01/12/2026 à 09:17 a été refusé. Solde disponible : 204 775 RWF. Réf 00981244.",
      "Votre paiement de 6 500 RWF à KIGALI SHOP est annulé. Solde Airtel Money : 33 215 RWF. ID MP261201.0921.D02295.",
      "Ntabwo wohereje 6,000 RWF kuri 0780000111 kuko amafaranga ufite kuri konti ya MoMo adahagije. Usigaranye 1,265 RWF. Nimero: 27750017733.",
      "Airtel Money: Igikorwa cyo kohereza 6,000 RWF nticyakunze. Usigaranye 1,265 RWF. TID: MP261201.0921.D02297.",
    ]
  ) {
    const r = readFinancialMessage(raw, "2026-12-01T10:00:00Z");
    assert(!r.ok || r.parsed.status === "failed", raw);
  }
});

// ------------------------------------------------- banks that never sign

const UNSIGNED = {
  provider: "bank_sms",
  institution: null,
  unsigned: true,
} as const;
const bankWallet = (id: string, over: Partial<WalletCandidate> = {}) =>
  wallet({ id, provider: "bank", ...over });
const left = (before: number, over = {}) => ({
  ...NO_CLUES,
  before,
  direction: "out" as const,
  occurredAt: AT,
  ...over,
});

Deno.test("reader: a payment is read whole when the bank is never named", () => {
  const r = readFinancialMessage(
    "6000.00 RWF has been successfully sent to TEST PERSON 4********1111. Ref. XFE11CAEDF111 on 19 Dec 2026 at 07:21 CAT. Balance: RWF 578.00 Transaction charge RWF 200.00, SMS alert charge RWF 4.00",
    AT,
  );
  assert(r.ok);
  assertEquals(r.owner, UNSIGNED);
  assertEquals(
    [
      r.parsed.direction,
      r.parsed.amount_rwf,
      r.parsed.fee_rwf,
      r.parsed.balance_after_rwf,
      r.parsed.counterparty_name,
      r.parsed.counterparty_reference,
    ],
    ["out", 6000, 204, 578, "TEST PERSON", "4********1111"],
  );
  assertEquals(cluesOf("", r.parsed), {
    account: null,
    otherAccount: "4********1111",
    before: 6782,
    direction: "out",
    occurredAt: "2026-12-19T07:21:00+02:00",
  });
});

Deno.test("reader: a stranger's 'you received' is not taken for a bank", () => {
  for (
    const typed of [
      "You have received RWF 50,000 from TEST PERSON 07*****123. Ref AB12345678 on 19/12/2026 at 10:00",
      "RWF 50,000 has been credited to you. Balance RWF 50,000",
      "RWF 50,000 received. Fee 0. Balance RWF 50,000. Ref 88120044",
    ]
  ) assertEquals(identifyOwner(typed), null, typed);
});

Deno.test("reader: both messages of one transfer between own accounts keep their own id", () => {
  const ref = "Ref XE66A212B0E35 on 19/12/2026 at 07:21.";
  const out = readFinancialMessage(
    `Equity Bank: RWF 5,000 sent to TEST PERSON 4********1111. ${ref} Balance RWF 578`,
    AT,
  );
  const into = readFinancialMessage(
    `Equity Bank: You have received RWF 5,000 from TEST LTD to your account 4********1111. ${ref}`,
    AT,
  );
  assert(out.ok && into.ok);
  assertEquals(out.parsed.external_transaction_id, "EQUITY:XE66A212B0E35");
  assertEquals(into.parsed.external_transaction_id, "EQUITY:XE66A212B0E35:IN");
});

Deno.test("wallet: the running balance says which account an unsigned payment left", () => {
  const personal = bankWallet("personal", { heldBefore: 52747 });
  const company = bankWallet("company", { heldBefore: 5782 });
  const both = [personal, company];
  const pick = (before: number, wallets = both) =>
    chooseWallet(mtnWallet, wallets, UNSIGNED, left(before));
  assertEquals(pick(52747), { ok: true, walletId: "personal", rerouted: true });
  assertEquals(pick(5781), { ok: true, walletId: "company", rerouted: true });
  // A gap, a wallet with no known balance, or two that agree: the person says.
  const asked = { ok: false, reason: "SEVERAL_MATCHING_WALLETS" } as const;
  assertEquals(pick(9000), asked);
  assertEquals(pick(52747, [bankWallet("new")]), asked);
  assertEquals(
    pick(52747, [personal, bankWallet("twin", { heldBefore: 52747 })]),
    asked,
  );
});

Deno.test("wallet: money typed as received on an empty wallet proves nothing", () => {
  const empty = bankWallet("empty", { heldBefore: 0 });
  const clues = { ...left(0), direction: "in" as const };
  assertEquals(chooseWallet(mtnWallet, [empty], UNSIGNED, clues).ok, false);
});

Deno.test("wallet: money sent to your other account did not leave that one", () => {
  const personal = bankWallet("personal", { knownEndings: ["4***1111"] });
  const company = bankWallet("company", { knownEndings: ["4***2222"] });
  const clues = left(5782, { otherAccount: "4********1111" });
  assertEquals(chooseWallet(mtnWallet, [personal, company], EQUITY, clues), {
    ok: true,
    walletId: "company",
    rerouted: true,
  });
  assertEquals(chooseWallet(mtnWallet, [personal], EQUITY, clues), {
    ok: false,
    reason: "NO_MATCHING_WALLET",
  });
});

Deno.test("wallet: a learned account number places a message, and a different one asks", () => {
  const equity = bankWallet("eq", { knownEndings: ["4********1111"] });
  assertEquals(
    chooseWallet(mtnWallet, [equity], UNSIGNED, account("4********1111")).ok,
    true,
  );
  assertEquals(
    chooseWallet(mtnWallet, [equity], EQUITY, account("4********2222")),
    { ok: false, reason: "SEVERAL_MATCHING_WALLETS" },
  );
});

Deno.test("clues: a card's number is not the account's", () => {
  assertEquals(ownEnding("KCB: Your card 5111**1111 was used at SHOP"), null);
  assertEquals(ownEnding("Your account 4***2222 was debited"), "4***2222");
});

const ARRIVED = "2026-12-20T15:00:00+02:00";

Deno.test("reader: something set up or planned is not a payment, however real it looks", () => {
  for (
    const message of [
      "Transfer set: RWF 75,000 from account *5286 to TEST PERSON *3029 on 19 Dec 2026 at 08:00. Reference MB-8PR61-T07. Balance: RWF 62,075.",
      "Direct debit mandate DD-20418 in favour of TEST LTD, RWF 24,000 monthly, has been set up on your account ****2038. First collection to follow. 19/12/2026",
      "Standing order of RWF 40,000 from a/c ****2038 to TEST PERSON has been registered. Ref SO-441802. Balance RWF 90,000",
      "Konti yawe ****2714 izakurwaho 15,000 Frw. Nimero: SV3028811. Asigaye 18,650 Frw.",
      // Dated after it arrived: it cannot have happened.
      "RWF 9,000 sent from your account ****2714 to TEST PERSON on 20/12/2026 at 21:30. Ref AB1234567. Balance RWF 12,000",
    ]
  ) {
    const r = readFinancialMessage(message, ARRIVED);
    assertEquals(r.ok, false, message);
  }
});

Deno.test("reader: with two accounts shown, each is on its own side", () => {
  const cases: [string, "in" | "out", string | null, string | null][] = [
    [
      "Votre compte N. ****6639 a ete debite de 300 000 FRW en faveur de TEST PERSON, compte ****2075.",
      "out",
      "6639",
      "2075",
    ],
    [
      "Interbank credit RWF 82,000 to a/c XXXX5947. Sender TEST PERSON, Cogebanque a/c XXXX1806.",
      "in",
      "5947",
      "1806",
    ],
    [
      "RWF 18,500 from your acct ending 3056 to TEST PERSON, acct ending 7214.",
      "out",
      "3056",
      "7214",
    ],
    // Nothing says whose the second one is: neither is taken for the person's.
    ["A/C XXXX3391 | RWF 500 | TEST PERSON XXXX6620", "out", null, null],
  ];
  const end = (s: string | null) => s && s.replace(/\D/g, "");
  for (const [message, direction, own, other] of cases) {
    const shown = accountsShown(message, direction);
    assertEquals([end(shown.own), end(shown.other)], [own, other], message);
  }
});

Deno.test("reader: bank wordings it was not written for: never a trap, never wrong money", async () => {
  const { received_at, cases } = JSON.parse(
    await Deno.readTextFile(
      new URL("./unseen-bank-cases.json", import.meta.url),
    ),
  ) as {
    received_at: string;
    cases: {
      id: string;
      message: string;
      expect:
        | {
          direction: string;
          amount: number;
          fee: number;
          balance: number | null;
          own_ending: string | null;
          other_ending: string | null;
        }
        | null;
    }[];
  };
  const wrong: string[] = [];
  let read = 0;
  for (const { id, message, expect } of cases) {
    const r = readFinancialMessage(message, received_at);
    if (!r.ok || r.parsed.status !== "success") continue;
    const p = r.parsed;
    if (
      expect && p.direction === expect.direction &&
      p.amount_rwf === expect.amount && p.fee_rwf === expect.fee &&
      p.balance_after_rwf ===
        (expect.balance === null ? null : Math.round(expect.balance))
    ) read++;
    else wrong.push(id);
    if (!expect) continue;
    // The account number picks the wallet, so a swap is as bad as a wrong
    // amount. Not knowing is allowed: the person is then asked.
    const clues = cluesOf(message, p);
    const end = (v: string | null) => v?.replace(/\D/g, "").slice(-3) ?? null;
    const [own, other] = [end(expect.own_ending), end(expect.other_ending)];
    if (clues.account && end(clues.account) !== own) {
      wrong.push(`${id}: own account ${clues.account}`);
    }
    if (clues.otherAccount && own && end(clues.otherAccount) === own) {
      wrong.push(`${id}: other account ${clues.otherAccount}`);
    }
    if (clues.otherAccount && other && end(clues.otherAccount) !== other) {
      wrong.push(`${id}: other account ${clues.otherAccount}, not ${other}`);
    }
  }
  assertEquals(wrong, []);
  // 134 of 180 when written. A drop means wordings we used to read are lost.
  assert(read >= 130, `only ${read} read`);
});

Deno.test("reader: a Kinyarwanda verb it does not know stops it", () => {
  const with_ = (verb: string) =>
    `RWF 55,000 ${verb} kuri konti yawe ****7203. Asigaye: RWF 203,600. Nimero: GT5519883.`;
  assertEquals(readFinancialMessage(with_("yakuwe"), ARRIVED).ok, true);
  for (const verb of ["byateganyijwe", "yasubijwe", "butegereje", "kohereza"]) {
    const r = readFinancialMessage(with_(verb), ARRIVED);
    assertEquals(r.ok ? "read" : r.reason, "unclear_status", verb);
  }
});

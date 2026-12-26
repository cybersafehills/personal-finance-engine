import { assert, assertEquals } from "jsr:@std/assert@1";
import { identifyOwner } from "../message-reader/identity.ts";
import { ownAccountDigits } from "../message-reader/fields.ts";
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
  assertEquals(chooseWallet(mtnWallet, [bk, equity], EQUITY, "4002***0118"), {
    ok: true,
    walletId: "eq",
    rerouted: true,
  });
  assertEquals(chooseWallet(mtnWallet, [bk], EQUITY).ok, false);
  assertEquals(
    chooseWallet(mtnWallet, [equity], EQUITY, "4002***9999").ok,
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
  assertEquals(chooseWallet(mtnWallet, [bk, equity], unnamed, "1000****0118"), {
    ok: true,
    walletId: "bk",
    rerouted: true,
  });
  // One bank wallet and no number: the person is asked, never guessed for.
  assertEquals(chooseWallet(mtnWallet, [equity], unnamed), {
    ok: false,
    reason: "SEVERAL_MATCHING_WALLETS",
  });
  for (const others of [[], [bk]]) {
    assertEquals(chooseWallet(mtnWallet, others, unnamed, "1000****9999"), {
      ok: false,
      reason: "NO_MATCHING_WALLET",
    });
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

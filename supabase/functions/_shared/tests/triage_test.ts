import { assertEquals } from "jsr:@std/assert@1";
import { readFinancialMessage } from "../message-reader/read.ts";
import { triage } from "../message-reader/triage.ts";

// Every message is recorded, recorded as failed, asked about, or ignored.
// All messages here are invented.
const AT = "2026-12-01T10:00:00Z";
const outcome = (raw: string) => {
  const t = triage(raw, readFinancialMessage(raw, AT), AT);
  return t.outcome === "ask" ? `ask:${t.reason}` : t.outcome;
};

const NOT_MONEY_MOVED: Record<string, string[]> = {
  declined: [
    "Airtel Money: Your payment of RWF 5,000 to KIGALI SHOP was declined. Balance: RWF 12,000. TID: MP261201.1000.D00001.",
    "Dear Customer, your transfer of RWF 40,000 from A/C 10****21 was not successful. Ref FT26120111. Bank of Kigali",
    "Votre paiement de 5 000 RWF n'a pas abouti. Solde: 12 000 RWF. Ref: 88112233. Airtel Money",
  ],
  "declined, in French": [
    "Ecobank : votre paiement de 38 000 RWF chez KIGALI SHOP le 01/12/2026 à 09:17 a été refusé. Solde disponible : 204 775 RWF. Réf 00981244.",
    "Votre paiement de 6 500 RWF à KIGALI SHOP est annulé. Solde Airtel Money : 33 215 RWF. ID MP261201.0921.D02295.",
    "Airtel Money : votre transfert de 6 500 RWF a échoué. Solde : 33 215 RWF. ID MP261201.0921.D02296.",
  ],
  "declined, in Kinyarwanda": [
    "Ntabwo wohereje 6,000 RWF kuri 0780000111 kuko amafaranga ufite kuri konti ya MoMo adahagije. Usigaranye 1,265 RWF. Nimero: 27750017733.",
    "Airtel Money: Igikorwa cyo kohereza 6,000 RWF nticyakunze. Usigaranye 1,265 RWF. TID: MP261201.0921.D02297.",
  ],
  "insufficient funds": [
    "Airtel Money: You have insufficient balance to send RWF 20,000 to 0730000111. Balance: RWF 1,200.",
    "Equity Bank: Transaction of RWF 90,000 failed due to insufficient funds. Ref 99120.",
  ],
  "failed, and says nothing was taken": [
    "Airtel Money: Your payment of RWF 5,000 to KIGALI SHOP failed. Your account has not been debited. Balance: RWF 12,000. TID: MP261201.1000.D00005.",
    "Equity Bank: Transfer of RWF 5,000 failed. RWF 5,000 debited has been reversed. Balance RWF 12,000. Ref 99121.",
  ],
  "wrong PIN": [
    "Airtel Money: Wrong PIN. Your transfer of RWF 5,000 was not completed. You have 2 attempts left.",
  ],
  "limit exceeded": [
    "Airtel Money: Transaction failed. RWF 2,500,000 is above your daily limit. TID: MP261201.1000.D00002.",
  ],
  pending: [
    "Airtel Money: Your transfer of RWF 5,000 to 0730000111 is being processed. TID: MP261201.1000.D00003.",
  ],
  "request to pay": [
    "Airtel Money: KIGALI SHOP requests RWF 7,000 from you. Enter your PIN to approve. TID: MP261201.1000.D00004.",
  ],
  "one-time code": [
    "Bank of Kigali: 482113 is your code for a payment of RWF 30,000. Do not share it.",
  ],
  advert: [
    "Y'ello, get 1GB at only 500 RWF. Dial *345*1# to buy.",
    "Airtel Money: Send RWF 1,000 or more today and win RWF 50,000!",
  ],
  "loan offer or reminder": [
    "MoKash: You qualify for a loan of RWF 50,000. Dial *182# to borrow.",
    "Dear customer, your loan of RWF 50,000 is due tomorrow. Pay to avoid a penalty.",
  ],
  "balance enquiry": [
    "Airtel Money: Your balance is RWF 45,300 as of 01/12/2026.",
  ],
  chat: [
    "I sent you 5,000 RWF yesterday, did you get it?",
    "Hi, please send 20,000 RWF for the rent.",
  ],
  "imitation of a payment message": [
    "You have received 50,000 RWF by mistake. Please send it back to 0780000999.",
    "Congratulations! 100,000 RWF has been sent to you. Call 0780000999 to claim.",
  ],
};

for (const [kind, messages] of Object.entries(NOT_MONEY_MOVED)) {
  Deno.test(`triage: ${kind} is never recorded as money moved, and never asked about`, () => {
    for (const raw of messages) {
      const got = outcome(raw);
      assertEquals(["failed", "ignore"].includes(got), true, `${got}: ${raw}`);
    }
  });
}

Deno.test("triage: only the provider's own unclear money message is asked about", () => {
  const cases: Array<[string, string]> = [
    [
      "Airtel Money: Transaction failed. You have sent RWF 9,000 to 0730000845 JANE DOE. Fee RWF 100. Bal RWF 18,550. TID: CI261201.0905.B61190.",
      "ask:unclear_outcome",
    ],
    [
      "BK: Transfer of RWF 130,000 to JANE DOE unsuccessful. A/C ****4471 debited RWF 130,000 on 01/12/2026 09:18. Ref FT26346X0733. Bal RWF 121,400.",
      "ask:unclear_outcome",
    ],
    [
      "Airtel Money: no response was received for your payment of RWF 13,460. The amount may have been deducted. TID: BP261201.0926.C08855.",
      "ask:unclear_outcome",
    ],
    [
      "Airtel Money: RWF 3,000 has been reversed to your wallet. TID: CI261201.1200.H00001. Balance: RWF 9,000.",
      "ask:money_returned",
    ],
    [
      "5000 RWF has been successfully sent to JANE DOE 2507*****111 . Ref. X1 77120045 on 01 Dec 2026 at 10:00",
      "ask:unclear_details",
    ],
  ];
  for (const [raw, want] of cases) assertEquals(outcome(raw), want, raw);
});

Deno.test("triage: success wording with failure wording is not recorded as success", () => {
  const raw =
    "TxId:29946098339*S*Your payment of 4,000 RWF to KIGALI SHOP 093011 was completed at 2026-12-01 09:58:56. Balance: 3,675 RWF. Fee 0 RWF. This transaction has failed.*EN#";
  assertEquals(outcome(raw).startsWith("record"), false);
});

Deno.test("triage: safety advice after a real payment does not hide it", () => {
  const raw =
    "Your transfer of RWF 50,000 to 0730000441 (JANE DOE) was successful. Fee: RWF 350. Airtel Money Balance: RWF 118,900. TID XC261201.0757.D55120. If you did not make this transaction call 100.";
  assertEquals(outcome(raw), "record");
});

Deno.test("triage: a surname that starts like a Kinyarwanda 'not' does not turn a payment into a failure", () => {
  for (
    const raw of [
      "*165*S*5000 RWF transferred to Aline NTIRENGANYA (250780000111) from 1000001 at 2026-12-01 09:00:00 .Fee: 100 RWF. New balance: 4000 RWF.",
      "Airtel Money: You have sent RWF 5,000 to Aline Ntirenganya 0730000111. TID: MP261201.1000.A00001. Balance: RWF 9,000.",
    ]
  ) assertEquals(outcome(raw), "record", raw);
});

import { assertEquals, assertRejects } from "jsr:@std/assert@1";
import { createClient } from "npm:@supabase/supabase-js@2";
import { NO_CLUES } from "../message-reader/fields.ts";
import { findWalletFor } from "../message-reader/wallet-lookup.ts";

// The real client, with only the network replaced: checks the request it sends
// and that it understands the reply's shape.
type Row = Record<string, unknown>;
function clientOver(rows: Row[], status = 200) {
  const urls: URL[] = [];
  const client = createClient("http://localhost", "test", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (input) => {
        const url = new URL(input instanceof Request ? input.url : `${input}`);
        urls.push(url);
        const id = url.searchParams.get("id")?.replace("eq.", "");
        const body = status === 200
          ? rows.filter((r) => !id || r.id === id)
          : { message: "down" };
        return Promise.resolve(
          new Response(JSON.stringify(body), {
            status,
            headers: { "content-type": "application/json" },
          }),
        );
      },
    },
  });
  return { client, urls };
}
const row = (id: string, provider: string, name = id): Row => ({
  id,
  workspace_id: "ws-1",
  name,
  provider,
  currency: "RWF",
  is_active: true,
  archived_at: null,
  financial_sources: {
    owner_user_id: "u-1",
    display_name: name,
    masked_identifier: null,
  },
});
const MTN = { provider: "mtn_momo", institution: null } as const;
const AIRTEL = { provider: "airtel_money", institution: null } as const;

Deno.test("wallet lookup: an MTN message on an MTN wallet needs one request", async () => {
  const { client, urls } = clientOver([row("mtn", "mtn_momo")]);
  assertEquals(await findWalletFor(client, "mtn", MTN, NO_CLUES), {
    ok: true,
    walletId: "mtn",
    rerouted: false,
  });
  assertEquals(urls.length, 1);
  assertEquals(urls[0].pathname, "/rest/v1/accounts");
  assertEquals(
    urls[0].searchParams.get("select"),
    "id,workspace_id,name,provider,currency,is_active,archived_at,financial_sources(owner_user_id,display_name,masked_identifier)",
  );
});

Deno.test("wallet lookup: an Airtel message finds the Airtel wallet in the same Space", async () => {
  const { client, urls } = clientOver([
    row("mtn", "mtn_momo"),
    row("airtel", "airtel_money"),
  ]);
  assertEquals(await findWalletFor(client, "mtn", AIRTEL, NO_CLUES), {
    ok: true,
    walletId: "airtel",
    rerouted: true,
  });
  assertEquals(urls[1].searchParams.get("workspace_id"), "eq.ws-1");
});

Deno.test("wallet lookup: a wallet with no recorded owner is the Space's only person's", async () => {
  const unowned = { ...row("bank", "bank"), financial_sources: null };
  const BK = { provider: "bank_sms", institution: "bank_of_kigali" } as const;
  for (const [people, ok] of [[1, true], [2, false]] as const) {
    const client = createClient("http://localhost", "test", {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        fetch: (input) => {
          const url = new URL(
            input instanceof Request ? input.url : `${input}`,
          );
          const body = url.pathname.endsWith("/workspace_memberships")
            ? ["u-1", "u-2"].slice(0, people).map((user_id) => ({ user_id }))
            : url.searchParams.get("id") === "eq.mtn"
            ? [row("mtn", "mtn_momo")]
            : [unowned];
          return Promise.resolve(
            new Response(JSON.stringify(body), {
              headers: { "content-type": "application/json" },
            }),
          );
        },
      },
    });
    assertEquals((await findWalletFor(client, "mtn", BK, NO_CLUES)).ok, ok);
  }
});

Deno.test("wallet lookup: a database error throws, so the message is retried", async () => {
  const { client } = clientOver([], 500);
  await assertRejects(() => findWalletFor(client, "mtn", MTN, NO_CLUES));
});

Deno.test("wallet lookup: a wallet's balance follows from its last message, answer or statement", async () => {
  const equityMessage = (balance: number) =>
    `5000.00 RWF has been successfully sent to Test PERSON 0*****1234 . Ref. XE11A111B1E11 on 16/12/2026 at 09:35 CAT. Balance: RWF ${balance}.40 Charges RWF 20.00`;
  const past = (over: Row): Row => ({
    occurred_at: "2026-12-16T07:35:00Z",
    created_at: "2026-12-16T07:36:00Z",
    direction: "out",
    balance_after_rwf: null,
    principal_effect_rwf: -5000,
    fee_effect_rwf: 0,
    momo_messages: null,
    message_checks: null,
    ...over,
  });
  const received = past({
    occurred_at: "2026-12-16T08:00:00Z",
    direction: "in",
    principal_effect_rwf: 1000,
  });
  const anchors: [string, Row[], Row[]][] = [
    ["message", [received, past({ balance_after_rwf: 52746 })], []],
    ["answer", [
      received,
      past({
        message_checks: [{
          momo_messages: { raw_message: equityMessage(52746) },
        }],
      }),
    ], []],
    ["statement", [received], [{
      amount_minor: 52746,
      as_of: "2026-12-16T07:40:00Z",
    }]],
  ];
  const clues = {
    ...NO_CLUES,
    before: 53746,
    direction: "out" as const,
    occurredAt: "2026-12-16T12:21:00+02:00",
  };
  const owner = {
    provider: "bank_sms",
    institution: null,
    unsigned: true,
  } as const;
  for (const [name, transactions, balances] of anchors) {
    const client = createClient("http://localhost", "test", {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        fetch: (input) => {
          const url = new URL(
            input instanceof Request ? input.url : `${input}`,
          );
          const body = url.pathname.endsWith("/transactions")
            ? transactions
            : url.pathname.endsWith("/balance_observations")
            ? balances
            : url.searchParams.get("id")
            ? [row("mtn", "mtn_momo")]
            : [row("mtn", "mtn_momo"), row("bank", "bank")];
          return Promise.resolve(
            new Response(JSON.stringify(body), {
              headers: { "content-type": "application/json" },
            }),
          );
        },
      },
    });
    assertEquals(await findWalletFor(client, "mtn", owner, clues), {
      ok: true,
      walletId: "bank",
      rerouted: true,
    }, name);
    assertEquals(
      (await findWalletFor(client, "mtn", owner, { ...clues, before: 9000 }))
        .ok,
      false,
      name,
    );
  }
});

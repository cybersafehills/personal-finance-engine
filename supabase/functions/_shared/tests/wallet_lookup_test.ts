import { assertEquals, assertRejects } from "jsr:@std/assert@1";
import { createClient } from "npm:@supabase/supabase-js@2";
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
  assertEquals(await findWalletFor(client, "mtn", MTN, null), {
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
  assertEquals(await findWalletFor(client, "mtn", AIRTEL, null), {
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
    assertEquals((await findWalletFor(client, "mtn", BK, null)).ok, ok);
  }
});

Deno.test("wallet lookup: a database error throws, so the message is retried", async () => {
  const { client } = clientOver([], 500);
  await assertRejects(() => findWalletFor(client, "mtn", MTN, null));
});

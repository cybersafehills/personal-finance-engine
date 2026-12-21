import { assertEquals } from "jsr:@std/assert@1";
import { balancePromptFor, orderForHome, recordBalanceHref } from "./home-wallets.ts";

Deno.test("default wallet comes first, the rest keep their order", () => {
  const out = orderForHome([
    { id: "a", isDefault: false },
    { id: "b", isDefault: true },
    { id: "c", isDefault: false },
  ]);
  assertEquals(out.map((c) => c.id), ["b", "a", "c"]);
});

Deno.test("no default leaves the order alone", () => {
  const out = orderForHome([{ id: "a", isDefault: false }, {
    id: "b",
    isDefault: false,
  }]);
  assertEquals(out.map((c) => c.id), ["a", "b"]);
});

Deno.test("empty stays empty", () => {
  assertEquals(orderForHome([]), []);
});

Deno.test("asks for a balance only when there is none or it is out of date", () => {
  assertEquals(balancePromptFor("unavailable"), "add");
  assertEquals(balancePromptFor("stale"), "update");
  assertEquals(balancePromptFor("confirmed"), null);
  assertEquals(balancePromptFor("estimated"), null);
});

Deno.test("the button opens that wallet's own balance form", () => {
  assertEquals(
    recordBalanceHref("5d795bc0-0000-4000-8000-000000000001"),
    "/wallets?record=5d795bc0-0000-4000-8000-000000000001#wallet-5d795bc0-0000-4000-8000-000000000001",
  );
});

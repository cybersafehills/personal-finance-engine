// Run: deno test --config web/lib/deno.json web/lib/app_content_test.ts
import { assert, assertEquals } from "jsr:@std/assert@1";
import { loadAppSettings, NO_APP_SETTINGS, readAppSettings, safeCode } from "./app-content.ts";
import { buildEkashCode } from "./pay/ekash.ts";

const PUBLISHED = {
  stamp: "x",
  services: [],
  settings: {
    ekash_code: "*182*9*2*{receiver}*{amount}#",
    ekash_limit: 5000000,
    airtel_menu: "*501#",
    balance_mtn: "*182*6*2#",
    balance_airtel: "",
    amounts: [500, 1500, 3000],
  },
};

Deno.test("the published values are used as they are", () => {
  assertEquals(readAppSettings(PUBLISHED), {
    ekashCode: "*182*9*2*{receiver}*{amount}#",
    ekashLimit: 5_000_000,
    airtelMenu: "*501#",
    balanceMtn: "*182*6*2#",
    balanceAirtel: null,
    amounts: [500, 1500, 3000],
  });
});

Deno.test("a published eKash code builds the code the person dials", () => {
  const built = buildEkashCode(readAppSettings(PUBLISHED).ekashCode!, "0725885223", "5000");
  assert(built.ok);
  assertEquals(built.display, "*182*9*2*0725885223*5000#");
  assertEquals(built.telHref, "tel:*182*9*2*0725885223*5000%23");
});

Deno.test("a code that forwards calls, holds a number or lacks a field is left out", () => {
  for (const bad of ["*21*0788123456#", "*21#", "*182*1*0788123456#", "**21*1#", "tel:*182#", "", null, 5]) {
    assertEquals(safeCode(bad), false, String(bad));
    assertEquals(readAppSettings({ settings: { airtel_menu: bad } }).airtelMenu, null);
  }
  assertEquals(readAppSettings({ settings: { ekash_code: "*182*1*2*{receiver}#" } }).ekashCode, null);
});

Deno.test("unusable limits and amounts are left out", () => {
  const s = readAppSettings({ settings: { ekash_limit: "10000000", amounts: [0, -5, 1.5, "500", 1000] } });
  assertEquals(s.ekashLimit, null);
  assertEquals(s.amounts, [1000]);
  for (const raw of [null, undefined, "x", {}, { settings: null }]) assertEquals(readAppSettings(raw), NO_APP_SETTINGS);
});

Deno.test("a failed read leaves everything out and never throws", async () => {
  const quiet = console.error;
  console.error = () => {};
  try {
    assertEquals(await loadAppSettings({ rpc: () => Promise.resolve({ data: null, error: { message: "down" } }) }), NO_APP_SETTINGS);
    assertEquals(await loadAppSettings({ rpc: () => Promise.reject(new Error("offline")) }), NO_APP_SETTINGS);
  } finally {
    console.error = quiet;
  }
  assertEquals((await loadAppSettings({ rpc: () => Promise.resolve({ data: PUBLISHED, error: null }) })).airtelMenu, "*501#");
});

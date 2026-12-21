import { assert, assertEquals } from "jsr:@std/assert@1";
import { hashKey, stickerForKey, stickersFor } from "./stickers.ts";

const NEUTRAL = /^(person|child|older-person|blond|curly-hair|white-hair|red-hair)(-t[1-5])?$/;

Deno.test("automatic stickers are gender-neutral people only, never the default yellow", () => {
  for (let i = 0; i < 500; i++) {
    assert(NEUTRAL.test(stickerForKey(`key-${i}`).id), `key-${i} got a gendered or non-person sticker`);
  }
});

Deno.test("the same key always gets the same sticker, ignoring case and spaces", () => {
  assertEquals(stickerForKey("Aline Uwase").id, stickerForKey("  aline uwase ").id);
  assertEquals(hashKey("a"), hashKey("a"));
});

Deno.test("automatic stickers still spread across the neutral set", () => {
  const used = new Set(Array.from({ length: 200 }, (_, i) => stickerForKey(`078${1000000 + i}`).id));
  assert(used.size > 25, `only ${used.size} distinct stickers`);
});

Deno.test("the picker still offers every person sticker, including man and woman roles", () => {
  const ids = stickersFor("people", 1).map((s) => s.id);
  assert(ids.includes("man-t1") && ids.includes("woman-t1"));
});

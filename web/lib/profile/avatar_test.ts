import { assertEquals } from "jsr:@std/assert@1";
import {
  checkPhotoBytes,
  DEFAULT_AVATAR,
  initials,
  isDefaultAvatar,
  MAX_AVATAR_BYTES,
  newPhotoPath,
  parseAvatar,
} from "./avatar.ts";

const id = "00000000-0000-4000-8000-000000000000";
const photo = "00000000-0000-4000-8000-000000000001";

Deno.test("initials come from names and handle email-only accounts", () => {
  assertEquals(initials("Yves Niyoyo"), "YN");
  assertEquals(initials("n-yves@example.com"), "NY");
  assertEquals(initials(""), "U");
});

Deno.test("owned photos and curated stickers are accepted, remote and cross-user paths never", () => {
  assertEquals(
    parseAvatar({ kind: "photo", color: "mint", path: `${id}/${photo}.jpg` }, id).kind,
    "photo",
  );
  assertEquals(
    parseAvatar({ kind: "photo", color: "mint", path: "https://example.com/tracker.jpg" }, id).kind,
    "initials",
  );
  assertEquals(
    parseAvatar({ kind: "photo", color: "mint", path: `11111111-0000-4000-8000-000000000000/${photo}.jpg` }, id).kind,
    "initials",
  );
  assertEquals(
    parseAvatar({ kind: "sticker", sticker: "leaf", color: "rose" }, id),
    { kind: "sticker", sticker: "leaf", color: "rose", path: null },
  );
  assertEquals(
    parseAvatar({ kind: "sticker", sticker: "unknown", color: "__proto__" }, id),
    DEFAULT_AVATAR,
  );
});

Deno.test("only an untouched avatar counts as the default", () => {
  assertEquals(isDefaultAvatar(DEFAULT_AVATAR), true);
  assertEquals(isDefaultAvatar({ ...DEFAULT_AVATAR, color: "rose" }), false);
  assertEquals(isDefaultAvatar({ ...DEFAULT_AVATAR, kind: "sticker", sticker: "sun" }), false);
});

Deno.test("photo bytes must be a JPEG small enough to be shown", () => {
  assertEquals(checkPhotoBytes(new Uint8Array()), "empty");
  assertEquals(checkPhotoBytes(new Uint8Array([0xff, 0xd8, 0xff])), "ok");
  assertEquals(checkPhotoBytes(new Uint8Array([0x89, 0x50, 0x4e])), "not_jpeg");
  const big = new Uint8Array(MAX_AVATAR_BYTES + 1);
  big[0] = 0xff;
  big[1] = 0xd8;
  assertEquals(checkPhotoBytes(big), "too_large");
});

Deno.test("a new photo always gets a new name inside the owner's folder", () => {
  assertEquals(newPhotoPath(id, photo), `${id}/${photo}.jpg`);
});

Deno.test("people stickers are accepted, old ids stay valid, unknown ids never", () => {
  assertEquals(
    parseAvatar({ kind: "sticker", sticker: "woman-farmer-t5", color: "mint" }, id).sticker,
    "woman-farmer-t5",
  );
  assertEquals(parseAvatar({ kind: "sticker", sticker: "cat", color: "mint" }, id).sticker, "cat");
  assertEquals(parseAvatar({ kind: "sticker", sticker: "not-a-sticker", color: "mint" }, id).kind, "initials");
  assertEquals(
    parseAvatar({ kind: "initials", color: "rose", chosen: true }, id),
    { kind: "initials", color: "rose", sticker: null, path: null, chosen: true },
  );
});

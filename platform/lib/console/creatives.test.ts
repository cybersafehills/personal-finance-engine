import test from "node:test";
import assert from "node:assert/strict";
import { checkImage, imageSize, suggestTextMode } from "./creatives.ts";

const png = (w: number, h: number) => {
  const b = new Uint8Array(33);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(b.buffer).setUint32(16, w); new DataView(b.buffer).setUint32(20, h);
  return b;
};
const jpeg = (w: number, h: number) => {
  const b = new Uint8Array(20);
  b.set([0xff, 0xd8, 0xff, 0xc0, 0, 11, 8, h >> 8, h & 255, w >> 8, w & 255, 3, 1, 0x22, 0]);
  return b;
};

test("reads PNG and JPEG dimensions", () => {
  assert.deepEqual(imageSize(png(1284, 600)), { width: 1284, height: 600, mime: "image/png" });
  assert.deepEqual(imageSize(jpeg(800, 800)), { width: 800, height: 800, mime: "image/jpeg" });
  assert.equal(imageSize(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31])), null);
});
test("accepts exact, 2x and slightly-off sizes", () => {
  assert.equal(checkImage(png(1284, 600), "wide").ok, true);
  assert.equal(checkImage(png(2568, 1200), "wide").ok, true);
  assert.equal(checkImage(jpeg(1280, 600), "wide").ok, true);
  assert.equal(checkImage(png(512, 512), "logo").ok, true);
});
test("rejects wrong shape, tiny and non-images", () => {
  const wrong = checkImage(png(800, 800), "wide");
  assert.equal(wrong.ok, false);
  assert.match(wrong.ok ? "" : wrong.message, /1284 × 600/);
  assert.equal(checkImage(png(300, 140), "wide").ok, false);
  assert.equal(checkImage(new Uint8Array(40), "wide").ok, false);
  assert.equal(checkImage(new Uint8Array(0), "wide").ok, false);
});
test("picks readable text over a brand colour", () => {
  assert.equal(suggestTextMode("#123456"), "light");
  assert.equal(suggestTextMode("#FFD400"), "dark");
  assert.equal(suggestTextMode("nope"), "light");
});

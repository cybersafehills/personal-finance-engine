import { assertEquals } from "jsr:@std/assert@1";

import { chapterIndexAt, clipAsset, clipHeight, segmentFills } from "./clip.ts";

const chapters = [{ atMs: 116 }, { atMs: 2531 }];

Deno.test("the first step shows from the very start, then each step from its time", () => {
  assertEquals(chapterIndexAt(0, chapters), 0);
  assertEquals(chapterIndexAt(2530, chapters), 0);
  assertEquals(chapterIndexAt(2531, chapters), 1);
  assertEquals(chapterIndexAt(9999, chapters), 1);
});

Deno.test("progress segments fill one after another and stay full at the end", () => {
  assertEquals(segmentFills(0, 4233, chapters), [0, 0]);
  assertEquals(segmentFills(2531, 4233, chapters), [1, 0]);
  assertEquals(segmentFills(4233, 4233, chapters), [1, 1]);
  assertEquals(segmentFills(99999, 4233, chapters), [1, 1]);
});

Deno.test("the shown height keeps the clip's shape", () => {
  assertEquals(clipHeight({ width: 100, height: 178 }), 178);
  assertEquals(clipHeight({ width: 200, height: 382 }), 191);
  assertEquals(clipHeight({ width: 0, height: 10 }), 100);
});

Deno.test("clip files are served from public/guides/<key>/", () => {
  assertEquals(clipAsset({ key: "app-experience-pay" }, "clip.mp4"), "/guides/app-experience-pay/clip.mp4");
});

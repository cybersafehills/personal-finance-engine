// Short real-app recordings shown in guide cards (suggestions and how-to tips).
// Each clip lives in public/guides/<key>/ as written by
// scripts/guides/encode-clips.mjs: clip.mp4, one still per step, and clip.json
// with the shape below. Pure helpers only, so they run under Deno tests too.

export type GuideChapter = { atMs: number; label: string; still: string };

export type GuideClipMeta = {
  key: string;
  width: number;
  height: number;
  durationMs: number;
  chapters: GuideChapter[];
};

export const GUIDE_CLIP_COPY = {
  replay: "Play again",
  previous: "Previous step",
  next: "Next step",
  stepOf: (step: number, total: number, label: string) => `${step} of ${total}: ${label}`,
} as const;

/** Width the clip is shown at, in CSS pixels; the height follows its shape. */
export const GUIDE_CLIP_WIDTH = 100;

export function clipAsset(meta: Pick<GuideClipMeta, "key">, file: string): string {
  return `/guides/${meta.key}/${file}`;
}

export function clipHeight(meta: Pick<GuideClipMeta, "width" | "height">, width = GUIDE_CLIP_WIDTH): number {
  if (meta.width <= 0) return width;
  return Math.round((width * meta.height) / meta.width);
}

/** The step showing at `ms` into the clip. The first step starts at 0 whatever its atMs. */
export function chapterIndexAt(ms: number, chapters: readonly Pick<GuideChapter, "atMs">[]): number {
  let index = 0;
  chapters.forEach((chapter, i) => {
    if (i > 0 && ms >= chapter.atMs) index = i;
  });
  return index;
}

/** How full each step's progress segment is (0 to 1) at `ms` into the clip. */
export function segmentFills(
  ms: number,
  durationMs: number,
  chapters: readonly Pick<GuideChapter, "atMs">[],
): number[] {
  return chapters.map((chapter, i) => {
    const start = i === 0 ? 0 : chapter.atMs;
    const end = i + 1 < chapters.length ? chapters[i + 1].atMs : durationMs;
    const fill = (ms - start) / Math.max(1, end - start);
    return Math.max(0, Math.min(1, fill));
  });
}

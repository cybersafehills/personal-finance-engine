import { MIN_TOUCH_TARGET, space } from "@/theme/tokens";

import { SKIN_TONES, stickerById } from "./stickers";

export const GRID_GAP = space[2];
/** Six columns: one per skin tone, and two whole jobs (person, woman, man) per row. */
export const MAX_COLUMNS = 6;
const MIN_COLUMNS = 3;
/** Rows of stickers shown at once. A longer category continues on the next page. */
export const ROWS_PER_PAGE = 3;

/** Equal square cells that fill `width` exactly and are never smaller than a touch target. */
export function stickerGrid(width: number) {
  const fit = Math.floor((width + GRID_GAP) / (MIN_TOUCH_TARGET + GRID_GAP));
  const columns = Math.max(MIN_COLUMNS, Math.min(MAX_COLUMNS, fit));
  return { columns, cell: (width - GRID_GAP * (columns - 1)) / columns };
}

/**
 * One row of six slots for the skin tones and backgrounds. Where the sticker grid has six
 * columns the slots sit exactly under them. On the narrowest phones the slots close up and
 * the row reaches slightly past its container (`inset` is negative), so all six stay on
 * one line at full touch size.
 */
export function swatchRow(width: number) {
  const slots = SKIN_TONES.length;
  const cell = (width - GRID_GAP * (slots - 1)) / slots;
  if (cell >= MIN_TOUCH_TARGET) return { cell, disc: cell, gap: GRID_GAP, inset: 0 };
  const spare = width - MIN_TOUCH_TARGET * slots;
  return { cell: MIN_TOUCH_TARGET, disc: MIN_TOUCH_TARGET - 6, gap: Math.max(0, spare / (slots - 1)), inset: Math.min(0, spare / 2) };
}

export function chunk<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** The same sticker in another skin tone. Stickers without tones are returned unchanged. */
export function withSkinTone(id: string, tone: number): string {
  const base = id.replace(/-t[1-5]$/, "");
  const next = tone ? `${base}-t${tone}` : base;
  return stickerById(next) ? next : id;
}

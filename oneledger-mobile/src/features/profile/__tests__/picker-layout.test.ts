import { chunk, GRID_GAP, stickerGrid, swatchRow, withSkinTone } from "../picker-layout";

// Screen width minus the page gutter (16 each side) and the group inset (18 each side).
const inner = (screen: number) => screen - 68;

it.each([[320, 5], [360, 5], [375, 6], [393, 6], [430, 6], [480, 6]])("fills a %ipt phone with %i equal columns of at least 44pt", (screen, columns) => {
  const grid = stickerGrid(inner(screen));
  expect(grid.columns).toBe(columns);
  expect(grid.cell).toBeGreaterThanOrEqual(44);
  expect(grid.cell * columns + GRID_GAP * (columns - 1)).toBeCloseTo(inner(screen));
});

it("puts the six swatches exactly under the six sticker columns", () => {
  const width = inner(393);
  expect(swatchRow(width)).toMatchObject({ cell: stickerGrid(width).cell, gap: GRID_GAP, inset: 0 });
});

it.each([320, 360])("keeps six 44pt swatches on one line on a %ipt phone", (screen) => {
  const { cell, gap, inset } = swatchRow(inner(screen));
  expect(cell).toBe(44);
  expect(cell * 6 + gap * 5).toBeCloseTo(inner(screen) - inset * 2);
  expect(inset).toBeGreaterThanOrEqual(-6);
});

it("chunks without dropping the short last row", () => {
  expect(chunk([1, 2, 3, 4, 5], 3)).toEqual([[1, 2, 3], [4, 5]]);
});

it("changes only the skin tone, and only where there is one", () => {
  expect(withSkinTone("woman-farmer", 5)).toBe("woman-farmer-t5");
  expect(withSkinTone("woman-farmer-t5", 2)).toBe("woman-farmer-t2");
  expect(withSkinTone("woman-farmer-t5", 0)).toBe("woman-farmer");
  expect(withSkinTone("genie", 3)).toBe("genie");
  expect(withSkinTone("leaf", 3)).toBe("leaf");
});

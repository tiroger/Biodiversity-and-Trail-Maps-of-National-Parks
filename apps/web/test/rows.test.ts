import { expect, it } from "vitest";

import { rows } from "@/lib/rows";

const mixed = (n: number) => Array.from({ length: n }, (_, i) => [4 / 3, 3 / 4, 16 / 9, 4 / 3, 1][(i * 7) % 5]!);

it("shows every photo whole, in order, with no gaps and no overlaps", () => {
  for (const sizes of ["wide", "middle", "phone"] as const) for (let n = 1; n <= 60; n++) {
    const ratios = mixed(n);
    const { tiles, height } = rows(ratios, sizes);
    expect(tiles).toHaveLength(n);
    tiles.forEach((tile, i) => {
      expect(tile.w / tile.h).toBeCloseTo(ratios[i]!, 1);
      const before = tiles[i - 1];
      if (before && before.y === tile.y) expect(tile.x).toBeCloseTo(before.x + before.w, 1);
      else { expect(tile.x).toBe(0); if (before) expect(tile.y).toBeCloseTo(before.y + before.h, 1); }
      expect(tile.x + tile.w).toBeLessThan(100.1);
    });
    expect(height).toBeCloseTo(tiles.at(-1)!.y + tiles.at(-1)!.h, 1);
  }
});
it("fills the last row like the others, and never lets one photo take over the screen", () => {
  for (let n = 6; n <= 170; n++) {
    const { tiles } = rows(mixed(n), "wide");
    const last = tiles.at(-1)!;
    expect(last.x + last.w).toBeGreaterThan(99.9);
    expect(Math.max(...tiles.map(({ h }) => h))).toBeLessThanOrEqual(34);
  }
  expect(rows([3 / 4], "wide").tiles[0]!.h).toBe(34);
});
it("has nothing to lay out without photos", () => expect(rows([], "phone")).toEqual({ tiles: [], height: 0 }));

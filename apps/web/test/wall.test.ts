import { describe, expect, it } from "vitest";

import { type Sizes, wall } from "../lib/wall";

describe.each<Sizes>(["wide", "middle", "phone"])("the photo wall, %s", (sizes) => {
  it("places every photo and leaves no gaps, however many there are", () => {
    for (let total = 1; total <= 64; total++) {
      const { tiles, height } = wall(total, sizes, total % 7);
      expect(tiles).toHaveLength(total);
      const covered = tiles.reduce((sum, tile) => sum + tile.w * tile.h, 0);
      expect(covered / (100 * height)).toBeCloseTo(1, 3);
      expect(tiles.every((tile) => tile.x + tile.w < 100.01 && tile.y + tile.h < height + 0.01)).toBe(true);
    }
  });
  it("gives the photo being pointed at more room without moving other rows", () => {
    const [still, pointed] = [wall(20, sizes), wall(20, sizes, 1)];
    expect(pointed.tiles[1]!.w).toBeGreaterThanOrEqual(still.tiles[1]!.w);
    expect(pointed.tiles.slice(8)).toEqual(still.tiles.slice(8));
  });
});
it("has an empty wall for no photos", () => expect(wall(0, "wide")).toEqual({ tiles: [], height: 0 }));

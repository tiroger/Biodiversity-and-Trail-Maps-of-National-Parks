import { expect, it } from "vitest";

import { cardBy, part } from "../lib/part";
import { FRAME, settle } from "../lib/settle";

// As crowded as the parks of the West are.
const tiles = settle(Array.from({ length: 64 }, (_, i) => ({ x: 20 + (i % 9) * 34 + (i > 50 ? 600 : 0), y: 60 + Math.floor(i / 9) * 60 })), 37, 2);

it("opens every card inside the map, and never over its own tile", () => {
  for (const tile of tiles) {
    const card = cardBy(tile, null);
    expect(card.x - card.w / 2).toBeGreaterThanOrEqual(0);
    expect(card.x + card.w / 2).toBeLessThanOrEqual(FRAME.width);
    expect(Math.abs(tile.x + 18.5 - card.x) > card.w / 2 + 18 || Math.abs(tile.y + 18.5 - card.y) > card.h / 2 + 18).toBe(true);
  }
});

it("leaves no other tile under the card, and none off the map", () => {
  tiles.forEach((tile, open) => {
    const card = cardBy(tile, null);
    part(tiles, open, card).forEach((move, i) => {
      if (i === open) return expect(move).toEqual({ x: 0, y: 0, scale: 1 });
      const [x, y] = [tiles[i]!.x + 18.5 + move.x, tiles[i]!.y + 18.5 + move.y];
      expect(Math.abs(x - card.x) >= card.w / 2 || Math.abs(y - card.y) >= card.h / 2).toBe(true);
      expect(x).toBeGreaterThan(0); expect(x).toBeLessThan(FRAME.width);
      expect(y).toBeGreaterThan(0); expect(y).toBeLessThan(FRAME.height);
    });
  });
});

it("leaves far tiles alone, and keeps the state in sight", () => {
  const far = [{ x: 0, y: 0, w: 37, h: 37 }, { x: 900, y: 500, w: 37, h: 37 }];
  expect(part(far, 0, cardBy(far[0]!, null))[1]).toEqual({ x: 0, y: 0, scale: 1 });
  // The state lies above the tile, so the card goes to its side.
  expect(cardBy({ x: 480, y: 300, w: 37, h: 37 }, { x: 440, y: 180, w: 120, h: 150 }).y).toBeGreaterThan(300);
});

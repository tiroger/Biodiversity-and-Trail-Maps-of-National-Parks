import { FRAME, type Spot } from "./settle";

/** A card that has opened by a tile. Its place is that of its middle. */
export type Card = { x: number; y: number; w: number; h: number };
export type Move = { x: number; y: number; scale: number };
const SIZE = { w: 270, h: 180 };
/** Between a tile and its card. */
const OFF = 7;
/** How far the room a card needs is felt, in card sizes from its middle. */
const REACH = 2.3;
const GAP = 5;
const STILL: Move = { x: 0, y: 0, scale: 1 };
const within = (value: number, least: number, most: number) => Math.max(least, Math.min(most, value));

const inside = ({ x, y, w, h }: Card, { x: left, y: top, w: wide, h: tall }: Spot) =>
  Math.max(0, Math.min(x + w / 2, left + wide) - Math.max(x - w / 2, left)) * Math.max(0, Math.min(y + h / 2, top + tall) - Math.max(y - h / 2, top));

/** Where a tile's card opens: beside the tile, never beyond the map, and on the side where it hides least of the park's state. */
export function cardBy(tile: Spot, state: Spot | null): Card {
  const { w, h } = SIZE;
  const [x, y] = [tile.x + tile.w / 2, tile.y + tile.h / 2];
  const [alongX, alongY] = [within(x, w / 2, FRAME.width - w / 2), within(y, h / 2, FRAME.height - h / 2)];
  const sides = [
    { w, h, x: alongX, y: tile.y - OFF - h / 2 }, { w, h, x: tile.x + tile.w + OFF + w / 2, y: alongY },
    { w, h, x: tile.x - OFF - w / 2, y: alongY }, { w, h, x: alongX, y: tile.y + tile.h + OFF + h / 2 },
  ].filter((card) => card.x >= w / 2 && card.x <= FRAME.width - w / 2 && card.y >= h / 2 && card.y <= FRAME.height - h / 2);
  const hides = (card: Card) => (state ? inside(card, state) : 0);
  // Above is best, unless another side is clearly better. A tile may be so large that it leaves no room, and then the card lies on it.
  return sides.reduce<Card | null>((best, card) => (best && hides(card) > hides(best) - w * h * .08 ? best : card), null) ?? { w, h, x: alongX, y: alongY };
}

/** The other tiles make room. The nearest move most, and each keeps to its own side, so the map can still be recognised. */
export function part(tiles: Spot[], open: number, card: Card): Move[] {
  return tiles.map((tile, i) => {
    if (i === open) return STILL;
    const [x, y] = [tile.x + tile.w / 2, tile.y + tile.h / 2];
    const [dx, dy] = [x - card.x || .1, y - card.y || .1];
    const [roomX, roomY] = [card.w / 2 + tile.w / 2 + GAP, card.h / 2 + tile.h / 2 + GAP];
    const far = Math.max(Math.abs(dx) / roomX, Math.abs(dy) / roomY);
    if (far >= REACH) return STILL;
    const push = (1 + (far * (REACH - 1)) / REACH) / far;
    const toX = within(card.x + dx * push, tile.w / 2, FRAME.width - tile.w / 2);
    let toY = within(card.y + dy * push, tile.h / 2, FRAME.height - tile.h / 2);
    // At the edge of the map the way out is up or down.
    if (Math.abs(toX - card.x) < roomX - 1 && Math.abs(toY - card.y) < roomY - 1) {
      const sides = [card.y - roomY, card.y + roomY].filter((at) => at >= tile.h / 2 && at <= FRAME.height - tile.h / 2);
      toY = sides.toSorted((a, b) => Math.abs(a - y) - Math.abs(b - y))[0] ?? toY;
    }
    return { x: toX - x, y: toY - y, scale: .72 + (.28 * far) / REACH };
  });
}

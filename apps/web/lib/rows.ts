import type { Sizes, Tile } from "./wall";

/** How tall a row should be, and how tall it may get, in hundredths of the width. */
const HEIGHT: Record<Sizes, { best: number; most: number }> = { wide: { best: 21, most: 34 }, middle: { best: 28, most: 48 }, phone: { best: 60, most: 134 } };
const round = (value: number) => Math.round(value * 1000) / 1000;

/**
 * Lays whole photos edge to edge in rows, in order and without cropping any.
 * It weighs every way to break them into rows, so the last row is as full as
 * the others. A row that would grow too tall stays short and does not reach
 * the other side.
 */
export function rows(ratios: number[], sizes: Sizes): { tiles: Tile[]; height: number } {
  const { best, most } = HEIGHT[sizes];
  const until = [0];
  for (const ratio of ratios) until.push(until.at(-1)! + ratio);
  const tall = (from: number, to: number) => 100 / (until[to]! - until[from]!);
  const cost = [0];
  const start = [0];
  for (let to = 1; to <= ratios.length; to++) {
    cost[to] = Infinity;
    for (let from = to - 1; from >= 0; from--) {
      const height = tall(from, to);
      const total = cost[from]! + Math.log(height / best) ** 2 + (height > most ? 4 : 0);
      if (total < cost[to]!) { cost[to] = total; start[to] = from; }
      if (height < best / 3) break;
    }
  }
  const breaks: number[] = [];
  for (let to = ratios.length; to > 0; to = start[to]!) breaks.unshift(to);
  const tiles: Tile[] = [];
  let y = 0;
  let from = 0;
  for (const to of breaks) {
    const height = Math.min(tall(from, to), most);
    for (let i = from; i < to; i++) tiles.push({ x: round((until[i]! - until[from]!) * height), y: round(y), w: round(ratios[i]! * height), h: round(height) });
    y += height;
    from = to;
  }
  return { tiles, height: round(y) };
}

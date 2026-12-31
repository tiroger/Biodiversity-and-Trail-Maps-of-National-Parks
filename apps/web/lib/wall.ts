/** Where one photo sits, in hundredths of the width of whatever holds it. */
export type Tile = { x: number; y: number; w: number; h: number };
export type Sizes = "wide" | "middle" | "phone";
type Rhythm = { count: number; height: number }[];

/** Rows take turns being tall and short, so a long wall never looks like a table. */
const RHYTHM: Record<Sizes, Rhythm> = {
  wide: [{ count: 4, height: 23 }, { count: 6, height: 14.5 }, { count: 5, height: 18 }],
  middle: [{ count: 3, height: 27 }, { count: 4, height: 21 }, { count: 2, height: 34 }],
  phone: [{ count: 1, height: 66 }, { count: 2, height: 50 }, { count: 2, height: 60 }],
};
const SHARES = [1.5, 1, 1.2, 0.85, 1.35, 0.95, 1.1];
const round = (value: number) => Math.round(value * 1000) / 1000;

/** Splits photos into rows. The last rows share what is left, so none is ever nearly empty. */
function rowsOf(total: number, rhythm: Rhythm): Rhythm {
  const rows: Rhythm = [];
  for (let left = total; left > 0; left -= rows.at(-1)!.count) {
    const next = rhythm[rows.length % rhythm.length]!;
    if (left >= next.count) { rows.push(next); continue; }
    const before = rows.pop();
    const both = (before?.count ?? 0) + left;
    // One row holds them if it can. Fewer photos make a taller row, up to a point.
    const tall = (count: number) => Math.min(rhythm[0]!.height * 1.5, (next.height * next.count) / count);
    if (!before) rows.push({ count: both, height: tall(both) });
    else if (both <= Math.max(...rhythm.map((row) => row.count))) rows.push({ count: both, height: before.height });
    else rows.push({ count: Math.ceil(both / 2), height: before.height }, { count: Math.floor(both / 2), height: before.height });
    break;
  }
  return rows;
}

/**
 * Lays photos edge to edge with no gaps. The one being pointed at takes more
 * of its row, and its neighbours make room.
 */
export function wall(total: number, sizes: Sizes, pointed = -1): { tiles: Tile[]; height: number } {
  const tiles: Tile[] = [];
  let y = 0;
  for (const { count, height } of rowsOf(total, RHYTHM[sizes])) {
    const first = tiles.length;
    const shares = Array.from({ length: count }, (_, i) => SHARES[(first + i) % SHARES.length]! * (first + i === pointed ? 1.6 : 1));
    const all = shares.reduce((sum, share) => sum + share, 0);
    let x = 0;
    for (const share of shares) {
      const w = (share / all) * 100;
      tiles.push({ x: round(x), y: round(y), w: round(w), h: round(height) });
      x += w;
    }
    y += height;
  }
  return { tiles, height: round(y) };
}

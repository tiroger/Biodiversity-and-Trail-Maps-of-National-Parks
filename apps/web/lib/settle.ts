/** The size every map of the country is drawn at. */
export const FRAME = { width: 1000, height: 620 };
/** A square or oblong tile, by its top left corner. */
export type Spot = { x: number; y: number; w: number; h: number };
export const tidy = (value: number) => Math.round(value * 10) / 10;

/** Pushes square tiles apart until none overlap, keeping each as near its own place as it can. */
export function settle(places: { x: number; y: number }[], side: number, gap: number): Spot[] {
  const { width, height } = FRAME;
  const room = side + gap;
  const at = places.map(({ x, y }) => ({ x, y }));
  const apart = () => {
    for (let i = 0; i < at.length; i++) for (let j = i + 1; j < at.length; j++) {
      const [a, b] = [at[i]!, at[j]!];
      const [dx, dy] = [b.x - a.x, b.y - a.y];
      const [overX, overY] = [room - Math.abs(dx), room - Math.abs(dy)];
      if (overX <= 0 || overY <= 0) continue;
      // The shorter way out moves them least.
      if (overX < overY) { const push = (overX / 2) * (dx < 0 ? -1 : 1); a.x -= push; b.x += push; }
      else { const push = (overY / 2) * (dy < 0 ? -1 : 1); a.y -= push; b.y += push; }
    }
    for (const tile of at) {
      tile.x = Math.max(side / 2, Math.min(width - side / 2, tile.x));
      tile.y = Math.max(side / 2, Math.min(height - side / 2, tile.y));
    }
  };
  for (let i = 0; i < 300; i++) {
    at.forEach((tile, k) => { tile.x += (places[k]!.x - tile.x) * 0.06; tile.y += (places[k]!.y - tile.y) * 0.06; });
    apart();
  }
  for (let i = 0; i < 200; i++) apart();
  return at.map(({ x, y }) => ({ x: tidy(x - side / 2), y: tidy(y - side / 2), w: side, h: side }));
}

/** A line from place to place, bending a little so it never looks like a road. Going back takes another way. */
export function trail(points: (readonly [number, number])[]): string {
  const round = (value: number) => Math.round(value * 10) / 10;
  return points.map(([x, y], i) => {
    if (!i) return `M${round(x)} ${round(y)}`;
    const [fromX, fromY] = points[i - 1]!;
    const bend = x >= fromX ? -.16 : .16;
    return `Q${round((fromX + x) / 2 + (y - fromY) * bend)} ${round((fromY + y) / 2 + (x - fromX) * bend)} ${round(x)} ${round(y)}`;
  }).join("");
}

/** The parks in the order they were visited. Two visits in a row to the same one are one place on the way. */
export const wayOf = (stops: { park_id: string }[]) => stops.map((stop) => stop.park_id).filter((id, i, ids) => id !== ids[i - 1]);

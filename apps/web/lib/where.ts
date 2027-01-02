/** Each park's outline, as rings of longitude and latitude. Two parts of a park may not overlap, so one list is enough. */
export type Outlines = Record<string, [number, number][][]>;
type Place = { lat: number; lng: number };

const KM = 111.2;
/** The outlines are simplified, a phone is not exact, and a visitor center can stand at the gate. */
const NEAR_KM = 1;

/** The park a place is in, or the one it is at the edge of. */
export function parkAt({ lat, lng }: Place, outlines: Outlines): string | null {
  // Around one place, the world is as good as flat.
  const east = KM * Math.cos((lat * Math.PI) / 180);
  let nearest: string | null = null, distance = NEAR_KM;
  for (const [park, rings] of Object.entries(outlines)) {
    let inside = false;
    for (const ring of rings) {
      for (let i = 1; i < ring.length; i++) {
        const x1 = (ring[i - 1]![0] - lng) * east, y1 = (ring[i - 1]![1] - lat) * KM, x2 = (ring[i]![0] - lng) * east, y2 = (ring[i]![1] - lat) * KM;
        if ((y1 > 0) !== (y2 > 0) && x1 + ((x2 - x1) * -y1) / (y2 - y1) > 0) inside = !inside;
        const length = (x2 - x1) ** 2 + (y2 - y1) ** 2;
        const along = length ? Math.min(1, Math.max(0, -(x1 * (x2 - x1) + y1 * (y2 - y1)) / length)) : 0;
        const off = Math.hypot(x1 + along * (x2 - x1), y1 + along * (y2 - y1));
        if (off < distance) { distance = off; nearest = park; }
      }
    }
    if (inside) return park;
  }
  return nearest;
}

let outlines: Promise<Outlines> | undefined;
/** Downloaded once, when the first photo is chosen. The photo's place is looked up on this device and sent nowhere. Undefined when they did not load. */
export async function parkOf(place: Place): Promise<string | null | undefined> {
  outlines ??= fetch("/life/data/outlines").then((response) => { if (!response.ok) throw new Error("No outlines"); return response.json() as Promise<Outlines>; });
  try { return parkAt(place, await outlines); } catch { outlines = undefined; return undefined; }
}

import type { LifeSpecies } from "@parks/core/life";

const lists = new Map<string, Promise<LifeSpecies[]>>();
const here = new Map<string, LifeSpecies[]>();
/** A park's list, if it has been loaded before. */
export const speciesNow = (parkId: string) => here.get(parkId);

/** One park's species list, downloaded once. */
export function speciesIn(parkId: string): Promise<LifeSpecies[]> {
  let list = lists.get(parkId);
  if (!list) {
    list = fetch(`/life/data/${encodeURIComponent(parkId)}`).then((response) => {
      if (!response.ok) throw new Error(`Could not load ${parkId}`);
      return response.json() as Promise<LifeSpecies[]>;
    });
    list.then((species) => here.set(parkId, species), () => lists.delete(parkId));
    lists.set(parkId, list);
  }
  return list;
}

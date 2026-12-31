import type { LifeSpecies } from "@parks/core/life";

const lists = new Map<string, Promise<LifeSpecies[]>>();

/** One park's species list, downloaded once. */
export function speciesIn(parkId: string): Promise<LifeSpecies[]> {
  let list = lists.get(parkId);
  if (!list) {
    list = fetch(`/life/data/${encodeURIComponent(parkId)}`).then((response) => {
      if (!response.ok) throw new Error(`Could not load ${parkId}`);
      return response.json() as Promise<LifeSpecies[]>;
    });
    list.catch(() => lists.delete(parkId));
    lists.set(parkId, list);
  }
  return list;
}

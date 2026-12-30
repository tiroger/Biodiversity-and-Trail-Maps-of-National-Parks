import { titleOf } from "./names.js";

const lists = new Map();

/** One park's species list, downloaded once. */
export function speciesIn(parkId) {
  if (!lists.has(parkId)) {
    const list = fetch(`/data/build/life/${parkId}.json`).then((response) => {
      if (!response.ok) throw new Error(`Could not load ${parkId}`);
      return response.json();
    });
    list.catch(() => lists.delete(parkId));
    lists.set(parkId, list);
  }
  return lists.get(parkId);
}

/** The same for one living thing in every park: parks file some under different scientific names. */
export const kindOf = (species) => `${species.group}:${titleOf(species).toLowerCase()}`;

import type { DatabaseSync } from "node:sqlite";

import type { Abundance, Conservation, LifeGroup, SpeciesCategory } from "../vocab.ts";

/** The groups children see. Each species category belongs to exactly one. */
export const LIFE_GROUP: Record<SpeciesCategory, LifeGroup> = {
  fish: "fish", bird: "birds", mammal: "mammals", reptile: "reptiles", amphibian: "reptiles",
  insect: "insects", spider_scorpion: "insects",
  crab_lobster_shrimp: "small", slug_snail: "small", invertebrate: "small",
  vascular_plant: "plants", nonvascular_plant: "plants", fungi: "fungi", algae: "fungi", microbe: "fungi",
};

export type LifePark = { id: string; name: string; latitude: number; longitude: number; species: number; photos: LifePhoto[] };
/** Photos by NPS itself only: outside photographers may not have agreed to reuse. */
export type LifePhoto = { url: string; alt: string; credit: string };
export type LifeSpecies = {
  id: string;
  scientific: string;
  common: string | null;
  group: string;
  order: string | null;
  family: string | null;
  abundance: Abundance;
  conservation: Conservation;
  /** Positions in the park list, for every park that has this on its own list. */
  parks: number[];
  picture: { url: string; page: string; credit: string } | null;
  /** Left out for the many that have none. `name` is the name of its files. */
  sound?: { name: string; verb: string | null; seconds: number; /** How loud it is, 0 to 9, 15 times a second. */ levels: string; credit: string; page: string };
};

/** The day the species lists were downloaded. */
export const speciesDate = (db: DatabaseSync) => (db.prepare("SELECT fetched_on FROM source WHERE source_id = 'nps-species'").get() as { fetched_on: string }).fetched_on;

export function lifeParks(db: DatabaseSync): LifePark[] {
  const photos = db.prepare("SELECT url, alt_text alt, credit FROM park_image WHERE park_id = ? AND free_to_use = 1 ORDER BY position");
  const parks = db.prepare(
    `SELECT p.park_id id, p.name, p.latitude, p.longitude, count(*) species
       FROM park p JOIN park_species ps USING (park_id) WHERE ps.presence = 'present' GROUP BY p.park_id ORDER BY p.name`,
  ).all() as Omit<LifePark, "photos">[];
  return parks.map((park) => ({ ...park, photos: photos.all(park.id) as LifePhoto[] }));
}

/** Every living thing in any park, in branches: [group, [[order, [[family, number of kinds], …]], …]]. */
export type AllLife = {
  groups: [LifeGroup, [string, [string, number][]][]][];
  /** The parks of each kind in turn, one character a park. The last park of a kind is moved up by LAST. */
  parks: string;
};
const FIRST = 48;
const LAST = 144;

/** Counts a living thing once, by common name where there is one, as parkLife does. */
export function allLife(db: DatabaseSync, parks: LifePark[]): AllLife {
  const position = new Map(parks.map((park, index) => [park.id, index]));
  const rows = db.prepare(
    `SELECT s.category, coalesce(s.common_name, s.scientific_name) name, min(s.species_id) first,
            coalesce(s.order_name, '') "order", coalesce(s.family_name, '') family, json_group_array(DISTINCT ps.park_id) park_ids
       FROM park_species ps JOIN species s USING (species_id) WHERE ps.presence = 'present' GROUP BY s.category, name`,
  ).all() as { category: SpeciesCategory; name: string; order: string; family: string; park_ids: string }[];
  const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  const kinds = rows.map((row) => ({ ...row, group: LIFE_GROUP[row.category] }))
    .sort((a, b) => compare(a.group, b.group) || compare(a.order, b.order) || compare(a.family, b.family) || compare(a.name, b.name));
  const groups: AllLife["groups"] = [];
  let text = "";
  for (const { group, order, family, park_ids } of kinds) {
    if (groups.at(-1)?.[0] !== group) groups.push([group, []]);
    const orders = groups.at(-1)![1];
    if (orders.at(-1)?.[0] !== order) orders.push([order, []]);
    const families = orders.at(-1)![1];
    if (families.at(-1)?.[0] !== family) families.push([family, 0]);
    families.at(-1)![1]++;
    const ids = (JSON.parse(park_ids) as string[]).map((id) => position.get(id)!).sort((a, b) => a - b);
    ids.forEach((id, i) => { text += String.fromCharCode(FIRST + id + (i === ids.length - 1 ? LAST : 0)); });
  }
  return { groups, parks: text };
}

/** The park positions of each kind, in the same order as the branches. */
export function readParks(text: string): number[][] {
  const lists: number[][] = [];
  let list: number[] = [];
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i) - FIRST;
    list.push(code % LAST);
    if (code >= LAST) { lists.push(list); list = []; }
  }
  return lists;
}

/**
 * Every species present in a park. Its other parks are found by common name
 * where there is one, because parks file one animal under different
 * scientific names; matching on the ID alone would invent "only here" species.
 */
export function parkLife(db: DatabaseSync, parks: LifePark[], parkId: string): LifeSpecies[] {
  const position = new Map(parks.map((park, index) => [park.id, index]));
  const rows = db.prepare(
    `WITH named AS (
       SELECT ps.park_id, ps.species_id, s.category || ':' || coalesce(s.common_name, s.scientific_name) name_key
         FROM park_species ps JOIN species s USING (species_id) WHERE ps.presence = 'present'
     ), places AS (SELECT name_key, json_group_array(DISTINCT park_id) park_ids FROM named GROUP BY name_key)
     SELECT s.species_id id, s.scientific_name scientific, s.common_name common, s.category,
            s.order_name "order", s.family_name family, ps.abundance, ps.conservation, places.park_ids,
            i.url, i.page_url, i.artist, i.license,
            a.sound, a.verb, a.seconds, a.levels, a.credit sound_credit, a.page_url sound_page
       FROM park_species ps JOIN species s USING (species_id)
       JOIN places ON places.name_key = s.category || ':' || coalesce(s.common_name, s.scientific_name)
       LEFT JOIN species_image i ON i.species_id = s.species_id
       LEFT JOIN species_sound a ON a.species_id = s.species_id
      WHERE ps.park_id = ? AND ps.presence = 'present' ORDER BY s.species_id`,
  ).all(parkId) as (Omit<LifeSpecies, "group" | "parks" | "picture" | "sound"> & {
    category: SpeciesCategory; park_ids: string; url: string | null; page_url: string; artist: string; license: string;
    sound: string | null; verb: string | null; seconds: number; levels: string; sound_credit: string; sound_page: string;
  })[];
  return rows.map(({ category, park_ids, url, page_url, artist, license, sound, verb, seconds, levels, sound_credit, sound_page, ...row }) => ({
    ...row,
    group: LIFE_GROUP[category],
    parks: (JSON.parse(park_ids) as string[]).map((id) => position.get(id)!).sort((a, b) => a - b),
    picture: url ? { url, page: page_url, credit: `${artist}, ${license}` } : null,
    ...(sound !== null && { sound: { name: sound, verb, seconds, levels, credit: sound_credit, page: sound_page } }),
  }));
}

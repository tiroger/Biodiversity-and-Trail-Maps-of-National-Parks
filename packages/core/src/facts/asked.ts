import type { DatabaseSync } from "node:sqlite";

import type { LifeGroup, SpeciesCategory } from "../vocab.ts";
import { LIFE_GROUP, type LifePhoto, type LifeSpecies } from "./life.ts";

/** What the page shows with an answer. Claude only names the ID, and all of this comes from the facts. */
export type AskedSpecies = Pick<LifeSpecies, "id" | "common" | "scientific" | "picture" | "sound"> & { group: LifeGroup; /** Every park with it on its list. */ parks: string[] };
export type AskedPark = { id: string; name: string; states: string[]; photo: LifePhoto | null };
export type AskedThing = { id: string; title: string; url: string; park: string; minutes: [number | null, number | null] };

/** One living thing, with what its other scientific names know about it, because parks file one animal under several. */
export function askedSpecies(db: DatabaseSync, id: string): AskedSpecies | null {
  const own = db.prepare("SELECT species_id id, common_name common, scientific_name scientific, category FROM species WHERE species_id = ?").get(id) as { id: string; common: string | null; scientific: string; category: SpeciesCategory } | undefined;
  if (!own) return null;
  const same = "s.category = ? AND (s.species_id = ? OR s.common_name = ?)";
  const named = [own.category, own.id, own.common];
  const parks = db.prepare(`SELECT DISTINCT ps.park_id id FROM species s JOIN park_species ps USING (species_id) WHERE ${same} AND ps.presence = 'present' ORDER BY 1`).all(...named) as { id: string }[];
  const picture = db.prepare(`SELECT i.url, i.page_url, i.artist, i.license FROM species s JOIN species_image i USING (species_id) WHERE ${same} ORDER BY s.species_id <> ? LIMIT 1`).get(...named, id) as { url: string; page_url: string; artist: string; license: string } | undefined;
  const sound = db.prepare(`SELECT a.sound name, a.verb, a.seconds, a.levels, a.credit, a.page_url page FROM species s JOIN species_sound a USING (species_id) WHERE ${same} ORDER BY s.species_id <> ? LIMIT 1`).get(...named, id) as NonNullable<LifeSpecies["sound"]> | undefined;
  const { category, ...rest } = own;
  return {
    ...rest, group: LIFE_GROUP[category], parks: parks.map((park) => park.id),
    picture: picture ? { url: picture.url, page: picture.page_url, credit: `${picture.artist}, ${picture.license}` } : null,
    ...(sound && { sound: { ...sound } }),
  };
}

export function askedPark(db: DatabaseSync, id: string): AskedPark | null {
  const park = db.prepare("SELECT park_id id, name, (SELECT json_group_array(state) FROM park_state s WHERE s.park_id = p.park_id) states FROM park p WHERE park_id = ?").get(id) as { id: string; name: string; states: string } | undefined;
  if (!park) return null;
  const photo = db.prepare("SELECT url, alt_text alt, credit FROM park_image WHERE park_id = ? AND free_to_use = 1 ORDER BY position LIMIT 1").get(id) as LifePhoto | undefined;
  return { ...park, states: JSON.parse(park.states), photo: photo ? { ...photo } : null };
}

export function askedThing(db: DatabaseSync, id: string): AskedThing | null {
  const thing = db.prepare("SELECT thing_id id, title, url, minutes_min least, minutes_max most, (SELECT park_id FROM thing_park p WHERE p.thing_id = t.thing_id LIMIT 1) park FROM thing_to_do t WHERE thing_id = ?").get(id) as { id: string; title: string; url: string; least: number | null; most: number | null; park: string } | undefined;
  if (!thing) return null;
  const { least, most, ...rest } = thing;
  return { ...rest, minutes: [least, most] };
}

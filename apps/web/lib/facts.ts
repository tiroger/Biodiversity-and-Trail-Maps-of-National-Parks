import "server-only";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import type { DatabaseSync } from "node:sqlite";

import { type Camp, campPlan, camps } from "@parks/core/camp";
import type { ColorSnapshot } from "@parks/core/colors";
import { type AllLife, allLife, lifeParks, parkLife, speciesDate } from "@parks/core/life";
import { openFacts } from "@parks/core/open";
import { type ParkCard, parkCards, parkPage } from "@parks/core/site";

import type { SiteColor } from "@/components/Tone";

/** Every page is built ahead of time from this file. While visitors browse, only the home site's notices read it, for the park codes. */
const FILE = path.join(process.cwd(), "../../data/build/park-facts.sqlite");
let db: DatabaseSync | undefined;
const facts = () => (db ??= openFacts(FILE));
/** SQLite rows have no prototype, and React only passes ordinary objects to the browser. */
const plain = <T>(value: T): T => JSON.parse(JSON.stringify(value));

/** Worked out from the photos by npm run sync:colors. A park without one keeps the site's usual colour. */
const COLORS = path.join(process.cwd(), "../../data/build/colors.json");
let colors: ColorSnapshot | undefined;
function colorOf(photo: string | undefined): SiteColor | null {
  colors ??= existsSync(COLORS) ? (JSON.parse(readFileSync(COLORS, "utf8")) as ColorSnapshot) : {};
  const color = photo && colors[photo];
  if (!color) return null;
  // Dark olive looks like mud, so dry-grass hues lean towards the forest.
  const hue = color.hue >= 86 && color.hue < 122 ? Math.round(122 + (color.hue - 86) * 0.7) : color.hue;
  // Strong enough to notice, and dark and calm enough to read on.
  return { hue, tone: Math.round(Math.min(0.075, Math.max(0.045, color.chroma * 0.65)) * 1000) / 1000 };
}

export type SitePark = ParkCard & { color: SiteColor | null };
let cards: SitePark[] | undefined;
export const allParks = () => (cards ??= plain(parkCards(facts())).map((park) => ({ ...park, color: colorOf(park.photo?.url) })));
export const onePark = (id: string) => {
  const card = allParks().find((park) => park.id === id);
  return card ? { ...plain(parkPage(facts(), card)), color: card.color } : null;
};

export const allCodes = () => facts().prepare("SELECT DISTINCT nps_api_code code FROM park").all().map(({ code }) => String(code));

/** Exact to about a hundred metres, as a photo up to a kilometre outside still counts. */
export const outlines = () => Object.fromEntries(facts().prepare("SELECT park_id, outline FROM park_boundary ORDER BY park_id").all().map(({ park_id, outline }) => [
  park_id, (JSON.parse(String(outline)) as { coordinates: number[][][][] }).coordinates.flat()
    .map((ring) => ring.map((point) => point.slice(0, 2).map((degrees) => Math.round(degrees * 1e3) / 1e3)).filter((point, i, all) => i === 0 || point.join() !== all[i - 1]!.join())),
]));

let trees: (ReturnType<typeof lifeParks>[number] & { color: SiteColor | null })[] | undefined;
export const treeParks = () => (trees ??= plain(lifeParks(facts())).map((park) => ({ ...park, color: colorOf(park.photos[0]?.url) })));
let everything: AllLife | undefined;
/** Parks the National Park Service has no species list for. */
export const treeless = () => allParks().filter((park) => !treeParks().some(({ id }) => id === park.id)).map(({ id, name, color }) => ({ id, name, color }));
export const allSpecies = () => (everything ??= allLife(facts(), treeParks()));
/** How many kinds of living things there are in all the parks together. */
export const allKinds = () => allSpecies().groups.reduce((sum, [, orders]) => sum + orders.reduce((n, [, families]) => n + families.reduce((m, [, kinds]) => m + kinds, 0), 0), 0);
export const listsFrom = () => speciesDate(facts());
export const speciesOf = (id: string) => parkLife(facts(), treeParks(), id);

/** Questions to begin with, each on a National Park Service photo. If that is ever taken down, only its band is left. */
const TRIES = [["Where can we hear a wolf?", "yell", "%wolf%"], ["Why do geysers erupt?", "yell", "%geyser%"], ["A shady tent site in August", "noca", "%camping%"]] as const;
export type Try = { question: string; photo: { url: string; alt: string; credit: string } | null };
let tries: Try[] | undefined;
export const askTries = () => (tries ??= TRIES.map(([question, park, title]) => ({
  question, photo: plain(facts().prepare("SELECT url, alt_text alt, credit FROM park_image WHERE park_id = ? AND title LIKE ? AND free_to_use = 1 ORDER BY position LIMIT 1").get(park, title) as Try["photo"] | undefined ?? null),
})));

let grounds: Camp[] | undefined;
export const allCamps = () => (grounds ??= plain(camps(facts())));
export const campOf = (id: string) => campPlan(facts(), id);

import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";

import { openFacts } from "./database.ts";
import type { PictureSnapshot } from "./pictures.ts";
import { fetchPictures, pictureNames } from "./pictures.ts";

/**
 * npm run sync:pictures - finds a photo for every animal with an everyday name,
 * and for plants and fungi that are common in some park. Needs no key. The first
 * run takes about 15 minutes, because Wikimedia limits how fast it answers.
 * It saves as it goes: run it again to carry on, or to look for new species.
 */
const directory = new URL("../../../../data/build/", import.meta.url);
const target = new URL("pictures.json", directory);
const draft = new URL("pictures.json.tmp", directory);
const names = (openFacts(new URL("park-facts.sqlite", directory).pathname).prepare(
  `SELECT scientific_name name, category IN ('vascular_plant', 'nonvascular_plant', 'fungi', 'algae', 'microbe') still
     FROM species JOIN park_species USING (species_id) WHERE presence = 'present' AND common_name IS NOT NULL
    GROUP BY species_id HAVING NOT still OR max(abundance IN ('common', 'abundant')) ORDER BY still, count(*) DESC, 1`,
).all() as { name: string }[]).map((row) => row.name);

const snapshot: PictureSnapshot = existsSync(target) ? JSON.parse(readFileSync(target, "utf8")) : { fetched_on: "", pictures: [] };
const known = new Set(snapshot.pictures.map((picture) => picture.scientific_name));
for await (const pictures of fetchPictures(names.filter((name) => !known.has(pictureNames(name)[0]!)))) {
  snapshot.pictures.push(...pictures);
  snapshot.fetched_on = new Date().toISOString().slice(0, 10);
  writeFileSync(draft, JSON.stringify(snapshot));
  renameSync(draft, target);
}
if (!snapshot.pictures.length) throw new Error("Wikimedia returned no usable photos.");
console.log(`${snapshot.pictures.length} photos saved for ${names.length} species names.`);

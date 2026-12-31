import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";

import { npsApiCodes } from "./database.ts";
import { checkSpecies, fetchSpecies, type SpeciesSnapshot } from "./species.ts";

/**
 * npm run sync:species - downloads every park's species list from NPS. Needs no
 * key and takes a minute or two. The lists change slowly, so it does nothing
 * when they are under a week old, unless --now is given.
 */
const WEEK_MS = 7 * 86_400_000;
const directory = new URL("../../../../data/build/", import.meta.url);
const target = new URL("species.json", directory);
const last = existsSync(target) ? (JSON.parse(readFileSync(target, "utf8")) as SpeciesSnapshot) : undefined;

if (last && Date.now() - Date.parse(last.fetched_on) < WEEK_MS && !process.argv.includes("--now")) {
  console.log(`The species lists are from ${last.fetched_on}, so they were not downloaded again.`);
} else {
  const snapshot = await fetchSpecies(npsApiCodes());
  checkSpecies(last, snapshot);
  mkdirSync(directory, { recursive: true });
  const draft = new URL("species.json.tmp", directory);
  writeFileSync(draft, JSON.stringify(snapshot));
  renameSync(draft, target);
  console.log(`Saved ${Object.values(snapshot.parks).reduce((sum, list) => sum + list.length, 0).toLocaleString("en-US")} species records.`);
}

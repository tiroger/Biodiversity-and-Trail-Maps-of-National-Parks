import { mkdirSync, renameSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { buildFacts, npsApiCodes } from "./database.ts";
import { fetchNpsParks } from "./nps.ts";

/**
 * npm run build:facts
 * Writes data/build/park-facts.sqlite. With NPS_API_KEY set it also imports
 * park descriptions, fees, activities and photos from the NPS API.
 */
const directory = fileURLToPath(new URL("../../../../data/build/", import.meta.url));
const target = `${directory}park-facts.sqlite`;
const draft = `${target}.tmp`;
mkdirSync(directory, { recursive: true });
rmSync(draft, { force: true });

const key = process.env.NPS_API_KEY;
const nps = key
  ? { npsParks: await fetchNpsParks(npsApiCodes(), key), npsFetchedOn: new Date().toISOString().slice(0, 10) }
  : {};
const report = buildFacts(draft, nps);
renameSync(draft, target);
console.table(report);
if (!key) console.log("NPS_API_KEY is not set: descriptions, fees, activities and photos were skipped.");

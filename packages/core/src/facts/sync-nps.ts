import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";

import { npsApiCodes } from "./database.ts";
import { checkNothingVanished, fetchNps, type NpsSnapshot } from "./nps.ts";

/** npm run sync:nps - downloads parks, campgrounds, alerts and activities. Needs NPS_API_KEY in .env. */
const key = process.env.NPS_API_KEY;
if (!key) throw new Error("Set NPS_API_KEY in .env first. Keys are free: https://www.nps.gov/subjects/developer/get-started.htm");
const directory = new URL("../../../../data/build/", import.meta.url);
mkdirSync(directory, { recursive: true });
const snapshot = await fetchNps(npsApiCodes(), key);
const target = new URL("nps.json", directory);
if (existsSync(target)) checkNothingVanished(JSON.parse(readFileSync(target, "utf8")) as NpsSnapshot, snapshot);
const draft = new URL("nps.json.tmp", directory);
writeFileSync(draft, JSON.stringify(snapshot));
renameSync(draft, target);
console.log(`Saved ${snapshot.parks.length} park records, ${snapshot.campgrounds.length} campgrounds, ${snapshot.alerts.length} alerts, ${snapshot.thingstodo.length} activities and ${snapshot.stamps?.length} stamp places.`);

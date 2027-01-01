import { existsSync, mkdirSync, readFileSync, renameSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";

import type { BoundarySnapshot } from "./boundaries.ts";
import { writeHelperFacts } from "./helper-facts.ts";
import type { CampsiteSnapshot } from "./campsites.ts";
import { buildFacts } from "./database.ts";
import type { NpsSnapshot } from "./nps.ts";
import type { PictureSnapshot } from "./pictures.ts";
import type { SpeciesSnapshot } from "./species.ts";

/**
 * npm run build:facts - writes data/build/park-facts.sqlite from the species
 * lists, and from the other downloads when they are there. The camp helper gets
 * a small copy, helper-facts.sqlite.
 */
const directory = fileURLToPath(new URL("../../../../data/build/", import.meta.url));
const target = `${directory}park-facts.sqlite`;
const draft = `${target}.tmp`;
const read = <T>(name: string): T | undefined => (existsSync(directory + name) ? (JSON.parse(readFileSync(directory + name, "utf8")) as T) : undefined);
mkdirSync(directory, { recursive: true });
rmSync(draft, { force: true });

const species = read<SpeciesSnapshot>("species.json");
if (!species) throw new Error("Run npm run sync:species first. It needs no key.");
const nps = read<NpsSnapshot>("nps.json");
const pictures = read<PictureSnapshot>("pictures.json");
const report = buildFacts(draft, species, nps, pictures, read<BoundarySnapshot>("boundaries.json"), read<CampsiteSnapshot>("campsites.json"));
renameSync(draft, target);
writeHelperFacts(target, `${directory}helper-facts.sqlite`);
console.table(report);
console.log(`Species lists are from ${species.fetched_on}.`);
console.log(nps ? `NPS data is from ${nps.fetched_on}.` : "No NPS download yet: run npm run sync:nps to add descriptions, photos, fees and campgrounds.");
if (!pictures) console.log("No species photos yet: run npm run sync:pictures to add them.");

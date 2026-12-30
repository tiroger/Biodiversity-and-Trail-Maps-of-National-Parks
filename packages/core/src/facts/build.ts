import { existsSync, mkdirSync, readFileSync, renameSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";

import type { BoundarySnapshot } from "./boundaries.ts";
import { buildFacts } from "./database.ts";
import type { NpsSnapshot } from "./nps.ts";
import type { PictureSnapshot } from "./pictures.ts";

/**
 * npm run build:facts - writes data/build/park-facts.sqlite, using the NPS
 * and species photo downloads when they are there.
 */
const directory = fileURLToPath(new URL("../../../../data/build/", import.meta.url));
const target = `${directory}park-facts.sqlite`;
const draft = `${target}.tmp`;
const read = <T>(name: string): T | undefined => (existsSync(directory + name) ? (JSON.parse(readFileSync(directory + name, "utf8")) as T) : undefined);
mkdirSync(directory, { recursive: true });
rmSync(draft, { force: true });

const nps = read<NpsSnapshot>("nps.json");
const pictures = read<PictureSnapshot>("pictures.json");
const report = buildFacts(draft, nps, pictures, read<BoundarySnapshot>("boundaries.json"));
renameSync(draft, target);
console.table(report);
console.log(nps ? `NPS data is from ${nps.fetched_on}.` : "No NPS download yet: run npm run sync:nps to add descriptions, photos, fees and campgrounds.");
if (!pictures) console.log("No species photos yet: run npm run sync:pictures to add them.");

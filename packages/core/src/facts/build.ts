import { existsSync, mkdirSync, readFileSync, renameSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { buildFacts } from "./database.ts";
import type { NpsSnapshot } from "./nps.ts";

/**
 * npm run build:facts - writes data/build/park-facts.sqlite, using the NPS
 * download from npm run sync:nps when there is one.
 */
const directory = fileURLToPath(new URL("../../../../data/build/", import.meta.url));
const target = `${directory}park-facts.sqlite`;
const draft = `${target}.tmp`;
const download = `${directory}nps.json`;
mkdirSync(directory, { recursive: true });
rmSync(draft, { force: true });

const nps = existsSync(download) ? (JSON.parse(readFileSync(download, "utf8")) as NpsSnapshot) : undefined;
const report = buildFacts(draft, nps);
renameSync(draft, target);
console.table(report);
console.log(nps ? `NPS data is from ${nps.fetched_on}.` : "No NPS download yet: run npm run sync:nps to add descriptions, photos, fees and campgrounds.");

import { mkdirSync, renameSync, writeFileSync } from "node:fs";

import { fetchBoundaries } from "./boundaries.ts";
import { parkSizes } from "./database.ts";

/** npm run sync:boundaries - downloads the outline of every park. Needs no key. */
const directory = new URL("../../../../data/build/", import.meta.url);
mkdirSync(directory, { recursive: true });
const snapshot = await fetchBoundaries(parkSizes());
const draft = new URL("boundaries.json.tmp", directory);
writeFileSync(draft, JSON.stringify(snapshot));
renameSync(draft, new URL("boundaries.json", directory));
console.log(`Saved ${Object.keys(snapshot.outlines).length} park outlines.`);

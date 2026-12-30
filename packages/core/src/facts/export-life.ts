import { mkdirSync, writeFileSync } from "node:fs";

import { openFacts } from "./database.ts";
import { lifeParks, parkLife } from "./life.ts";

/** npm run build:life - one JSON file per park for the tree of life page. */
const build = new URL("../../../../data/build/", import.meta.url);
const target = new URL("life/", build);
mkdirSync(target, { recursive: true });
const db = openFacts(new URL("park-facts.sqlite", build).pathname);
const parks = lifeParks(db);
writeFileSync(new URL("parks.json", target), JSON.stringify(parks));
for (const park of parks) writeFileSync(new URL(`${park.id}.json`, target), JSON.stringify(parkLife(db, parks, park.id)));
console.log(`Wrote ${parks.length} parks to data/build/life/`);

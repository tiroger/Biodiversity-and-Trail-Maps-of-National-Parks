import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { type ColorSnapshot, colorOf } from "./colors.ts";
import { openFacts } from "./open.ts";
import { parkCards } from "./site.ts";

/**
 * npm run sync:colors - works out each park's colour from its main photo. Run
 * it after build:facts. A photo that cannot be read is left out, and its park
 * keeps the site's usual colour.
 */
const directory = new URL("../../../../data/build/", import.meta.url);
const target = new URL("colors.json", directory);
const known: ColorSnapshot = existsSync(target) ? JSON.parse(readFileSync(target, "utf8")) : {};
const db = openFacts(fileURLToPath(new URL("park-facts.sqlite", directory)));
const urls = [...new Set(parkCards(db).flatMap((park) => (park.photo ? [park.photo.url] : [])))];
db.close();

const colors: ColorSnapshot = {};
const missed: string[] = [];
const waiting = [...urls];
async function work() {
  for (let url = waiting.pop(); url; url = waiting.pop()) {
    const before = known[url];
    if (before) { colors[url] = before; continue; }
    try {
      const small = url.includes("wikimedia.org") ? url.replace(/\/\d+px-/, "/250px-") : `${url}?width=250&quality=80`;
      const response = await fetch(small, { headers: { "User-Agent": "national-parks-family-site/1.0" }, signal: AbortSignal.timeout(20_000) });
      if (!response.ok) throw new Error(String(response.status));
      colors[url] = await colorOf(new Uint8Array(await response.arrayBuffer()));
    } catch { missed.push(url); }
  }
}
await Promise.all(Array.from({ length: 6 }, work));
const draft = new URL("colors.json.tmp", directory);
writeFileSync(draft, JSON.stringify(Object.fromEntries(urls.flatMap((url) => (colors[url] ? [[url, colors[url]]] : [])))));
renameSync(draft, target);
console.log(`Saved the colours of ${Object.keys(colors).length} parks.${missed.length ? ` Could not read: ${missed.join(", ")}` : ""}`);

import { spawn } from "node:child_process";
import { createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";

import { type Booking, bookingsByMonth, type CampsiteSnapshot, type CampgroundCut, facilityOf, fields, type RidbSite, shorten, toCampsite } from "./campsites.ts";
import type { NpsSnapshot } from "./nps.ts";

/**
 * npm run sync:campsites - every campsite NPS lets people book at Recreation.gov,
 * and how last year's bookings of it went. The result is kept in the repository,
 * so nothing else needs the key. Run it again each spring, when Recreation.gov
 * publishes another year. It needs unzip, and about 500 MB for the download.
 *
 * The bookings have a postcode for each customer. Only totals leave this script.
 */
const API = "https://ridb.recreation.gov/api/v1";
const root = new URL("../../../../", import.meta.url);
const target = new URL("data/source/campsites.json", root);
const downloads = new URL("data/build/", root);
const key = process.env.RECREATIONS_GOVERNMENT_API_KEY;
if (!key) throw new Error("RECREATIONS_GOVERNMENT_API_KEY is not set in .env. It is free: https://ridb.recreation.gov/");
if (!existsSync(new URL("nps.json", downloads))) throw new Error("Run npm run sync:nps first.");
mkdirSync(downloads, { recursive: true });

async function get<T>(path: string): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    const response = await fetch(API + path, { headers: { apikey: key! }, signal: AbortSignal.timeout(30_000) }).catch((error: Error) => error);
    if (response instanceof Response && response.ok) return (await response.json()) as T;
    const reason = response instanceof Response ? `${response.status}` : response.message;
    if (attempt === 4) throw new Error(`Recreation.gov did not answer ${path}: ${reason}`);
    await new Promise((done) => setTimeout(done, attempt * 2000));
  }
}

async function sitesOf(facility: string): Promise<RidbSite[]> {
  const sites: RidbSite[] = [];
  for (let offset = 0; ; offset += 50) {
    const page = await get<{ RECDATA: RidbSite[]; METADATA: { RESULTS: { TOTAL_COUNT: number } } }>(`/facilities/${facility}/campsites?limit=50&offset=${offset}`);
    sites.push(...page.RECDATA);
    if (offset + 50 >= page.METADATA.RESULTS.TOTAL_COUNT) return sites;
  }
}

const nps = JSON.parse(readFileSync(new URL("nps.json", downloads), "utf8")) as NpsSnapshot;
const names = new Map(nps.campgrounds.flatMap(({ reservationUrl, name }) => { const id = facilityOf(reservationUrl ?? null); return id ? [[id, name] as const] : []; }));
const campgrounds: Record<string, CampgroundCut> = {};
const waiting = [...names];
await Promise.all(Array.from({ length: 6 }, async () => {
  for (let next = waiting.pop(); next; next = waiting.pop()) {
    const [id, name] = next;
    const sites = (await sitesOf(id)).flatMap((site) => toCampsite(site) ?? []);
    // A wilderness permit has no sites of its own.
    if (sites.length) campgrounds[id] = { name, sites: sites.sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }) || a.id.localeCompare(b.id)), months: {} };
  }
}));
console.log(`${Object.keys(campgrounds).length} campgrounds, ${Object.values(campgrounds).reduce((sum, { sites }) => sum + sites.length, 0)} sites.`);

/** The newest year that is there. Its name is the year it ends in, in September. */
async function yearFile(): Promise<URL> {
  for (let year = new Date().getFullYear(); ; year--) {
    const file = new URL(`reservations${year}.zip`, downloads);
    if (existsSync(file)) return file;
    const response = await fetch(`https://ridb.recreation.gov/downloads/reservations${year}.zip`);
    if (!response.ok || !response.body || !/zip/.test(response.headers.get("content-type") ?? "")) { await response.body?.cancel(); continue; }
    console.log(`Downloading the bookings of ${year}.`);
    await pipeline(Readable.fromWeb(response.body as never), createWriteStream(`${fileURLToPath(file)}.part`));
    renameSync(`${fileURLToPath(file)}.part`, file);
    return file;
  }
}

const day = (text: string) => Date.parse(text.slice(0, 10)) / 86_400_000;
const date = (number: number) => new Date(number * 86_400_000).toISOString().slice(0, 10);
const unzip = spawn("unzip", ["-p", fileURLToPath(await yearFile())], { stdio: ["ignore", "pipe", "inherit"] });
const bookings = new Map<string, Booking[]>();
const nights: [number, number] = [Infinity, -Infinity];
let broken = 0;
let columns = 0;
let at: Record<"facilityid" | "productid" | "startdate" | "enddate" | "orderdate", number> | undefined;
for await (const line of createInterface({ input: unzip.stdout, crlfDelay: Infinity })) {
  if (!at) {
    const heads = fields(line);
    columns = heads.length;
    const place = (name: string) => { const i = heads.indexOf(name); if (i < 0) throw new Error(`The bookings have no column called ${name}.`); return i; };
    at = { facilityid: place("facilityid"), productid: place("productid"), startdate: place("startdate"), enddate: place("enddate"), orderdate: place("orderdate") };
    continue;
  }
  // Most lines are tickets and other agencies' sites, so only the rest are taken apart.
  if (!line.includes('"CAMPING"') || !line.includes('"NPS"')) continue;
  const row = fields(line);
  // A line break inside somebody's own words cuts a booking in two.
  if (row.length !== columns) { broken++; continue; }
  const facility = row[at.facilityid]!;
  if (!campgrounds[facility]) continue;
  const [first, end, ordered] = [day(row[at.startdate]!), day(row[at.enddate]!), day(row[at.orderdate]!)];
  if (!(end > first) || end - first > 60 || Number.isNaN(ordered)) continue;
  nights[0] = Math.min(nights[0], first);
  nights[1] = Math.max(nights[1], first);
  const list = bookings.get(facility);
  const booking = { site: row[at.productid]!, first, nights: end - first, ordered };
  if (list) list.push(booking); else bookings.set(facility, [booking]);
}
let strangers = 0;
for (const [facility, list] of bookings) {
  const campground = campgrounds[facility]!;
  const known = new Map(campground.sites.map((site) => [site.id, site]));
  const ours = list.filter(({ site }) => known.has(site));
  strangers += list.length - ours.length;
  // A stay at the end of September goes on into a month that is otherwise from the year before.
  const year = ours.map((booking) => ({ ...booking, nights: Math.min(booking.nights, nights[1] + 1 - booking.first) }));
  const { sites, months } = bookingsByMonth(year, (number) => new Date(number * 86_400_000).getUTCMonth() + 1);
  campground.months = months;
  for (const [id, months] of sites) known.get(id)!.months = months;
}
const total = [...bookings.values()].reduce((sum, list) => sum + list.length, 0);
console.log(`${total} bookings at ${bookings.size} campgrounds. ${strangers} were for sites that are not listed any more. ${broken} lines could not be read.`);

if (existsSync(target)) {
  const had = Object.keys((JSON.parse(readFileSync(target, "utf8")) as CampsiteSnapshot).campgrounds).length;
  if (Object.keys(campgrounds).length < had / 2) throw new Error(`Recreation.gov sent ${Object.keys(campgrounds).length} campgrounds. Last time there were ${had}.`);
}
// One site to a line, so a later change is easy to see.
const lines = Object.entries(campgrounds).sort(([a], [b]) => a.localeCompare(b)).map(([id, { name, sites, months }]) =>
  `${JSON.stringify(id)}:{"name":${JSON.stringify(name)},"months":${JSON.stringify(months)},"sites":[\n${sites.map((site) => JSON.stringify(shorten(site))).join(",\n")}]}`);
writeFileSync(target, `{"fetched_on":${JSON.stringify(new Date().toISOString().slice(0, 10))},"nights":${JSON.stringify(nights.map(date))},"campgrounds":{\n${lines.join(",\n")}}}\n`);
console.log("They are in data/source/campsites.json.");

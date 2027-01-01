import { spawn } from "node:child_process";
import { createWriteStream, existsSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import type { IncomingMessage } from "node:http";
import { get } from "node:https";
import { createInterface } from "node:readline";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";

import { type Booking, type BookingsFile, bookingsByMonth, type CampgroundCut, type CampsiteSnapshot, checkCampsites, facilityOf, fields, isCounted, keepBookings, type RidbSite, shorten, toCampsite } from "./campsites.ts";
import { latestCampsites } from "./database.ts";
import type { NpsSnapshot } from "./nps.ts";

/**
 * npm run sync:campsites - every campsite NPS lets people book at Recreation.gov,
 * and how last year's bookings of it went. It does nothing when the last download
 * is under a week old, unless --now is given.
 *
 * Recreation.gov publishes the bookings once a year, in one file of about 500 MB.
 * It is only downloaded when it is new, and needs unzip. It has a postcode for
 * each customer. Only totals leave this script, and the file is deleted.
 */
const WEEK_MS = 7 * 86_400_000;
const API = "https://ridb.recreation.gov/api/v1";
const directory = new URL("../../../../data/build/", import.meta.url);
const target = new URL("campsites.json", directory);
const key = process.env.RECREATIONS_GOVERNMENT_API_KEY;
const read = <T>(name: string): T | undefined => (existsSync(new URL(name, directory)) ? (JSON.parse(readFileSync(new URL(name, directory), "utf8")) as T) : undefined);

const last = latestCampsites(read<CampsiteSnapshot>("campsites.json"));
if (Date.now() - Date.parse(last.fetched_on) < WEEK_MS && !process.argv.includes("--now")) {
  console.log(`The campsites are from ${last.fetched_on}, so they were not downloaded again.`);
} else {
  if (!key) throw new Error("RECREATIONS_GOVERNMENT_API_KEY is not set in .env. It is free: https://ridb.recreation.gov/");
  const nps = read<NpsSnapshot>("nps.json");
  if (!nps) throw new Error("Run npm run sync:nps first.");

  const campgrounds = await everyCampground(nps);
  const now = keepBookings(last, { fetched_on: new Date().toISOString().slice(0, 10), campgrounds });
  checkCampsites(last, now);
  // Saved before the bookings, so that a problem with those never holds back the rest.
  save(now);
  console.log(`Saved ${Object.keys(campgrounds).length} campgrounds with ${Object.values(campgrounds).reduce((sum, { sites }) => sum + sites.length, 0)} sites.`);

  const file = await newestBookings(now.bookings.year);
  if (isCounted(now, file)) console.log(`The bookings of ${now.bookings.year} are still the newest.`);
  else save(await countBookings(now, file));
}

function save(snapshot: CampsiteSnapshot): void {
  const { campgrounds, ...about } = snapshot;
  // One site to a line, so a later change is easy to see.
  const lines = Object.entries(campgrounds).sort(([a], [b]) => a.localeCompare(b)).map(([id, { name, sites, months }]) =>
    `${JSON.stringify(id)}:{"name":${JSON.stringify(name)},"months":${JSON.stringify(months)},"sites":[\n${sites.map((site) => JSON.stringify(shorten(site))).join(",\n")}]}`);
  const draft = new URL("campsites.json.tmp", directory);
  writeFileSync(draft, `${JSON.stringify(about).slice(0, -1)},"campgrounds":{\n${lines.join(",\n")}}}\n`);
  renameSync(draft, target);
}

// --------------------------------------------------------------- the sites --

/** Asks up to four times, because a busy moment passes. A plain no, such as 403, is an answer. */
async function reach(address: string, init: RequestInit): Promise<Response> {
  for (let attempt = 1; ; attempt++) {
    const response = await fetch(address, { ...init, signal: AbortSignal.timeout(30_000) }).catch((error: Error) => error);
    if (response instanceof Response && response.status < 500 && response.status !== 429) return response;
    if (attempt === 4) throw new Error(`Recreation.gov did not answer ${address}: ${response instanceof Response ? response.status : response.message}`);
    await new Promise((done) => setTimeout(done, attempt * 2000));
  }
}

async function ask<T>(path: string): Promise<T> {
  const response = await reach(API + path, { headers: { apikey: key! } });
  if (!response.ok) throw new Error(`Recreation.gov answered ${response.status} for ${path}.`);
  return (await response.json()) as T;
}

async function sitesOf(facility: string): Promise<RidbSite[]> {
  // By their number, because a list that changes between two pages can name one twice.
  const sites = new Map<string, RidbSite>();
  for (let offset = 0; ; offset += 50) {
    const page = await ask<{ RECDATA: RidbSite[]; METADATA: { RESULTS: { TOTAL_COUNT: number } } }>(`/facilities/${facility}/campsites?limit=50&offset=${offset}`);
    for (const site of page.RECDATA) sites.set(site.CampsiteID, site);
    if (offset + 50 >= page.METADATA.RESULTS.TOTAL_COUNT) return [...sites.values()];
  }
}

async function everyCampground(nps: NpsSnapshot): Promise<Record<string, CampgroundCut>> {
  const found: Record<string, CampgroundCut> = {};
  const waiting = [...new Map(nps.campgrounds.flatMap(({ reservationUrl, name }) => { const id = facilityOf(reservationUrl ?? null); return id ? [[id, name] as const] : []; }))];
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let next = waiting.pop(); next; next = waiting.pop()) {
      const [id, name] = next;
      const sites = (await sitesOf(id)).flatMap((site) => toCampsite(site) ?? []);
      // A wilderness permit has no sites of its own.
      if (sites.length) found[id] = { name, sites: sites.sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }) || a.id.localeCompare(b.id)), months: {} };
    }
  }));
  return found;
}

// ------------------------------------------------------------ the bookings --

function addressOf(year: number): string { return `https://ridb.recreation.gov/downloads/reservations${year}.zip`; }

/** The newest file there is, and no older than the one already counted. Each is named after the year it ends in, in September. */
async function newestBookings(counted: number): Promise<BookingsFile> {
  for (let year = new Date().getUTCFullYear(); year >= counted; year--) {
    const response = await reach(addressOf(year), { method: "HEAD" });
    if (response.ok && /zip/.test(response.headers.get("content-type") ?? "")) return { year, changed: response.headers.get("last-modified") ?? "" };
    // This is how it says that there is no such file.
    if (![200, 403, 404].includes(response.status)) throw new Error(`Recreation.gov answered ${response.status} for the bookings of ${year}.`);
  }
  throw new Error(`Recreation.gov has no bookings for ${counted} or later.`);
}

/** Not with fetch: over HTTP/2, which newer Node versions choose, this server is many times slower. */
async function download(address: string, to: URL): Promise<void> {
  const signal = AbortSignal.timeout(6 * 60_000);
  const response = await new Promise<IncomingMessage>((done, failed) => { get(address, { signal }, done).once("error", failed); });
  if (response.statusCode !== 200) { response.resume(); throw new Error(`Recreation.gov answered ${response.statusCode} for ${address}.`); }
  await pipeline(response, createWriteStream(to), { signal });
}

async function countBookings(now: CampsiteSnapshot, file: BookingsFile): Promise<CampsiteSnapshot> {
  console.log(`Downloading the bookings of ${file.year}.`);
  const zip = new URL("bookings.zip", directory);
  try {
    await download(addressOf(file.year), zip).catch(() => download(addressOf(file.year), zip));
    return await countIn(zip, now, file);
  } finally {
    rmSync(zip, { force: true });
  }
}

function day(text: string): number { return Date.parse(text.slice(0, 10)) / 86_400_000; }
function date(number: number): string { return new Date(number * 86_400_000).toISOString().slice(0, 10); }

async function countIn(zip: URL, now: CampsiteSnapshot, file: BookingsFile): Promise<CampsiteSnapshot> {
  const unzip = spawn("unzip", ["-p", fileURLToPath(zip)], { stdio: ["ignore", "pipe", "inherit"] });
  const ended = new Promise<number | null>((done, failed) => { unzip.once("close", done); unzip.once("error", failed); });
  // It is waited for after the last line. Until then a failure must not stop the script by itself.
  ended.catch(() => {});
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
    if (!now.campgrounds[facility]) continue;
    const [first, end, ordered] = [day(row[at.startdate]!), day(row[at.enddate]!), day(row[at.orderdate]!)];
    if (!(end > first) || end - first > 60 || Number.isNaN(ordered)) continue;
    nights[0] = Math.min(nights[0], first);
    nights[1] = Math.max(nights[1], first);
    const list = bookings.get(facility);
    const booking = { site: row[at.productid]!, first, nights: end - first, ordered };
    if (list) list.push(booking); else bookings.set(facility, [booking]);
  }
  const code = await ended;
  if (code !== 0) throw new Error(`The bookings of ${file.year} did not arrive whole: unzip ended with ${code}.`);
  const count = [...bookings.values()].reduce((sum, list) => sum + list.length, 0);
  // Part of a year would make the missing months look closed.
  if (!(nights[1] - nights[0] > 350) || count < now.bookings.count / 2) throw new Error(`The bookings of ${file.year} are not a whole year: ${count} of them, and last time ${now.bookings.count}.`);

  let strangers = 0;
  const campgrounds = Object.fromEntries(Object.entries(now.campgrounds).map(([facility, { name, sites }]) => {
    const known = new Set(sites.map(({ id }) => id));
    const list = bookings.get(facility) ?? [];
    const ours = list.filter(({ site }) => known.has(site));
    strangers += list.length - ours.length;
    // A stay at the end of September goes on into a month that is otherwise from the year before.
    const year = ours.map((booking) => ({ ...booking, nights: Math.min(booking.nights, nights[1] + 1 - booking.first) }));
    const booked = bookingsByMonth(year, (number) => new Date(number * 86_400_000).getUTCMonth() + 1);
    return [facility, { name, sites: sites.map((site) => ({ ...site, months: booked.sites.get(site.id) ?? {} })), months: booked.months }];
  }));
  console.log(`${count} bookings at ${bookings.size} campgrounds. ${strangers} were for sites that are not listed any more. ${broken} lines could not be read.`);
  return { ...now, nights: [date(nights[0]), date(nights[1])], bookings: { ...file, count, campgrounds: Object.keys(campgrounds).sort() }, campgrounds };
}

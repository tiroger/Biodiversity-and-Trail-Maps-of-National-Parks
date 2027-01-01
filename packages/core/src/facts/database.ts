import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

import { parse } from "csv-parse/sync";

import type { BoundarySnapshot } from "./boundaries.ts";
import { type CampsiteSnapshot, facilityOf, halfGone, lengthen, readName, PHOTOS, strays } from "./campsites.ts";
import { toNotice } from "./notices.ts";
import type { NpsSnapshot } from "./nps.ts";
import { durationMinutes, isKingsCanyon, isKingsCanyonStamp, openMonths, siteCount, stampPlaces, toProfile, yesNo } from "./nps.ts";
import type { PictureSnapshot } from "./pictures.ts";
import { pictureNames, thumbnail, UNSUITABLE } from "./pictures.ts";
import type { SoundCut } from "./sounds.ts";
import type { SpeciesRow, SpeciesSnapshot } from "./species.ts";
import { mostCommon, speciesId, strongerRecord, toSpecies } from "./species.ts";

const root = new URL("../../../../", import.meta.url);
const PATHS = {
  schema: new URL("schema.sql", import.meta.url),
  parks: new URL("data/source/parks.csv", root),
  photos: new URL("data/source/park-photos.csv", root),
  sounds: new URL("data/source/sounds.csv", root),
  cuts: new URL("data/source/sounds.json", root),
  campsites: new URL("data/source/campsites.json", root),
};

export const PARK_COUNT = 64;
/** NPS publishes an empty list for Gateway Arch. */
const MAY_HAVE_NO_SPECIES = new Set(["jeff"]);

/**
 * One animal must have one name, or it becomes two on the tree and in the
 * badges. Farm cattle and house cats are listed under their wild ancestors.
 */
const COMMON_NAME_FIXES: Record<string, string> = {
  "bos-taurus": "Domestic Cattle", "felis-silvestris": "Domestic Cat", "bison-bison": "American Bison",
  "aeorestes-cinereus": "Hoary Bat", "caprimulgus-vociferus": "Eastern Whip-poor-will",
  "picoides-dorsalis-fasciatus": "American Three-toed Woodpecker", "rallus-longirostris": "Clapper Rail",
};

export type BuildReport = {
  parks: number;
  profiles: number;
  campgrounds: number;
  campsites: number;
  alerts: number;
  thingsToDo: number;
  speciesPhotos: number;
  speciesSounds: number;
  stampPlaces: number;
  species: number;
  parkSpecies: number;
  present: number;
  sourceRows: number;
  mergedDuplicates: number;
};

export { openFacts } from "./open.ts";

/** Builds the whole facts database, or throws and leaves nothing usable behind. */
export function buildFacts(path: string, species: SpeciesSnapshot, nps?: NpsSnapshot, pictures?: PictureSnapshot, boundaries?: BoundarySnapshot, campsites?: CampsiteSnapshot): BuildReport {
  const db = new DatabaseSync(path);
  try {
    db.exec(readFileSync(PATHS.schema, "utf8"));
    db.exec("BEGIN");
    addSources(db, species.fetched_on, nps?.fetched_on);
    addParks(db);
    if (nps) {
      addProfiles(db, nps.parks);
      addCampgrounds(db, nps.campgrounds);
      addCampsites(db, latestCampsites(campsites));
      addAlerts(db, nps.alerts);
      addThingsToDo(db, nps.thingstodo);
      addStampPlaces(db, nps.stamps ?? []);
    }
    addChosenPhotos(db);
    if (boundaries) addBoundaries(db, boundaries);
    const counts = addSpecies(db, species);
    addSounds(db);
    if (pictures) addPictures(db, pictures);
    db.exec("COMMIT");
    const report = { ...totals(db), ...counts };
    verify(db, report);
    db.exec("VACUUM");
    return report;
  } finally {
    db.close();
  }
}

function addSources(db: DatabaseSync, speciesFetchedOn: string, npsFetchedOn: string | undefined): void {
  const insert = db.prepare("INSERT INTO source VALUES (?, ?, ?, ?, ?)");
  insert.run("park-list", "NPS boundary data and Wikipedia's list of national parks", "https://en.wikipedia.org/wiki/List_of_national_parks_of_the_United_States", "2026-12-30", "See data/source/README.md.");
  insert.run("nps-species", "National Park Service species lists (NPSpecies)", "https://irma.nps.gov/NPSpecies/", speciesFetchedOn, null);
  if (npsFetchedOn) insert.run("nps-api", "National Park Service", "https://www.nps.gov/subjects/developer/", npsFetchedOn, null);
}

function addBoundaries(db: DatabaseSync, { fetched_on, outlines }: BoundarySnapshot): void {
  db.prepare("INSERT INTO source VALUES ('nps-boundaries', 'NPS Land Resources Division', 'https://public-nps.opendata.arcgis.com/', ?, 'Simplified. Not for legal or navigation use.')").run(fetched_on);
  const insert = db.prepare("INSERT INTO park_boundary VALUES (?, ?, 'nps-boundaries')");
  for (const [parkId, outline] of Object.entries(outlines)) insert.run(parkId, JSON.stringify(outline));
}

/** The last download, or the copy in the repository when that is newer. The copy is where a new computer starts. */
export function latestCampsites(download?: CampsiteSnapshot): CampsiteSnapshot {
  const copy = JSON.parse(readFileSync(PATHS.campsites, "utf8")) as CampsiteSnapshot;
  return download && download.fetched_on >= copy.fetched_on ? download : copy;
}

/** Each campground is known at Recreation.gov by the number in its reservation address. */
function addCampsites(db: DatabaseSync, { fetched_on, nights, campgrounds }: CampsiteSnapshot): void {
  db.prepare("INSERT INTO source VALUES ('recreation-gov', 'Recreation.gov', 'https://ridb.recreation.gov/', ?, ?)").run(fetched_on, `Bookings for ${nights.join(" to ")}. Not which sites are free now.`);
  const used = new Set<string>();
  const site = db.prepare("INSERT INTO campsite VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'recreation-gov')");
  const siteMonth = db.prepare("INSERT INTO campsite_month VALUES (?, ?, ?, ?, ?, ?)");
  const month = db.prepare("INSERT INTO campground_booking VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'recreation-gov')");
  for (const { campground_id, reservation_url } of db.prepare("SELECT campground_id, reservation_url FROM campground").all() as { campground_id: string; reservation_url: string | null }[]) {
    const facility = facilityOf(reservation_url) ?? "";
    const campground = campgrounds[facility];
    // When NPS gives two campgrounds one address, the sites belong to the first.
    if (!campground || used.has(facility)) continue;
    used.add(facility);
    const sites = campground.sites.map(lengthen);
    const lost = strays(sites);
    for (const entry of sites) {
      const [longitude, latitude] = (!lost.has(entry.id) && entry.at) || [null, null];
      const { name, kind, ours } = readName(entry.name, entry.kind);
      site.run(entry.id, campground_id, name, entry.loop, kind, latitude, longitude, entry.people, entry.vehicle_ft, entry.shade, entry.electric, entry.campfire, entry.pets,
        Number(entry.accessible), Number(entry.reservable && ours), entry.photo && PHOTOS + entry.photo[0], entry.photo?.[1] ?? null);
      for (const [number, [open, taken, ahead, again]] of Object.entries(entry.months)) siteMonth.run(entry.id, Number(number), open, taken, ahead < 0 ? null : ahead, again);
    }
    for (const [number, { open, taken, gone, again, late }] of Object.entries(campground.months)) month.run(campground_id, Number(number), open, taken, halfGone(gone), again, late, JSON.stringify(gone));
  }
}

function addPictures(db: DatabaseSync, snapshot: PictureSnapshot): void {
  db.prepare("INSERT INTO source VALUES ('wikimedia', 'Wikimedia Commons, found through Wikidata', 'https://commons.wikimedia.org/', ?, 'Each photo has its own author and licence.')").run(snapshot.fetched_on);
  const byName = new Map(snapshot.pictures.filter((picture) => !UNSUITABLE.has(picture.scientific_name)).map((picture) => [picture.scientific_name, picture]));
  const insert = db.prepare("INSERT INTO species_image VALUES (?, ?, ?, ?, ?, ?, 'wikimedia')");
  for (const { species_id, scientific_name } of db.prepare("SELECT species_id, scientific_name FROM species").all() as { species_id: string; scientific_name: string }[]) {
    const picture = pictureNames(scientific_name).map((name) => byName.get(name)).find(Boolean);
    if (picture) insert.run(species_id, thumbnail(picture.url), picture.page_url, picture.artist, picture.license, picture.license_url);
  }
}

/** One recording can be of several species, when parks file one animal under different scientific names, or under a subspecies. */
function addSounds(db: DatabaseSync): void {
  db.prepare("INSERT INTO source VALUES ('nps-sounds', 'National Park Service recordings', 'https://www.nps.gov/subjects/sound/gallery.htm', '2027-01-01', 'Public domain. Each has its own credit. Not to be played in a park.')").run();
  const cuts = JSON.parse(readFileSync(PATHS.cuts, "utf8")) as Record<string, SoundCut>;
  const insert = db.prepare(
    `INSERT INTO species_sound SELECT species_id, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 'nps-sounds' FROM species
      WHERE scientific_name = ?1 OR substr(scientific_name, 1, length(?1) + 1) = ?1 || ' '`);
  for (const row of readCsv(PATHS.sounds)) {
    const cut = cuts[row.name!];
    if (!cut || cut.source !== row.audio_url) throw new Error(`Run npm run sync:sounds: ${row.name} has changed`);
    for (const name of row.species!.split("|")) insert.run(name, row.name!, row.verb || null, cut.seconds, cut.levels, row.title!, row.credit!, row.page_url!);
  }
}

function readCsv(path: URL): Record<string, string>[] {
  return parse(readFileSync(path, "utf8"), { columns: true }) as Record<string, string>[];
}

/** The codes to ask the NPS API for: 63 records for the 64 parks. */
export function npsApiCodes(): string[] {
  return [...new Set(readCsv(PATHS.parks).map((row) => row.nps_api_code!))];
}

export function parkSizes(): { park_id: string; acres: number }[] {
  return readCsv(PATHS.parks).map((row) => ({ park_id: row.park_id!, acres: Number(row.acres) }));
}

function addParks(db: DatabaseSync): void {
  const park = db.prepare("INSERT INTO park VALUES (?, ?, ?, ?, ?, ?, ?, 'park-list')");
  const state = db.prepare("INSERT INTO park_state VALUES (?, ?)");
  for (const row of readCsv(PATHS.parks)) {
    park.run(row.park_id!, row.nps_api_code!, row.name!, Number(row.latitude), Number(row.longitude), Number(row.acres), row.established_on!);
    for (const code of row.states!.split("|")) state.run(row.park_id!, code);
  }
}

/** Sequoia and Kings Canyon share one NPS record, so both parks receive it. */
function addProfiles(db: DatabaseSync, records: NpsSnapshot["parks"]): void {
  const profile = db.prepare("INSERT INTO park_profile VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'nps-api')");
  const fee = db.prepare("INSERT INTO park_fee VALUES (?, ?, ?, ?, ?, 'nps-api')");
  const activity = db.prepare("INSERT INTO park_activity VALUES (?, ?, 'nps-api')");
  const image = db.prepare("INSERT INTO park_image VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'nps-api')");
  for (const record of records) {
    const p = toProfile(record);
    for (const park_id of parksForCode(db, p.npsApiCode)) {
      profile.run(park_id, p.summary, p.description, p.weather, p.url, p.vehicleFeeUsd, p.timedEntry, p.timedEntryNote);
      p.fees.forEach((f, i) => fee.run(park_id, i, f.title, f.amountUsd, f.description));
      p.activities.forEach((name) => activity.run(park_id, name));
      p.images.forEach((img, i) => image.run(park_id, i, img.url, img.title, img.altText, img.caption, img.credit, Number(img.npsPhoto)));
    }
  }
}

/** Public domain photos for parks where NPS offers only outside photographers' work. Any photo NPS takes itself comes first. */
function addChosenPhotos(db: DatabaseSync): void {
  db.prepare("INSERT INTO source VALUES ('chosen-photos', 'Wikimedia Commons, chosen by hand', 'https://commons.wikimedia.org/', '2026-12-30', 'Public domain. See data/source/park-photos.csv.')").run();
  const image = db.prepare("INSERT INTO park_image SELECT ?1, coalesce(max(position) + 1, 0), ?2, ?3, ?4, NULL, ?5, 1, 'chosen-photos' FROM park_image WHERE park_id = ?1");
  for (const row of readCsv(PATHS.photos)) image.run(row.park_id!, row.url!, row.title!, row.alt_text!, row.credit!);
}

function parksForCode(db: DatabaseSync, code: string): string[] {
  const ids = (db.prepare("SELECT park_id FROM park WHERE nps_api_code = ? ORDER BY park_id").all(code) as { park_id: string }[]).map((row) => row.park_id);
  if (!ids.length) throw new Error(`NPS code "${code}" matches no park`);
  return ids;
}

function addCampgrounds(db: DatabaseSync, records: NpsSnapshot["campgrounds"]): void {
  const campground = db.prepare("INSERT INTO campground VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'nps-api')");
  const month = db.prepare("INSERT INTO campground_month VALUES (?, ?, ?)");
  for (const record of records) {
    const id = record.id.toLowerCase();
    const latitude = record.latitude ? Number(record.latitude) : null;
    const longitude = record.longitude ? Number(record.longitude) : null;
    let [parkId] = parksForCode(db, record.parkCode);
    if (record.parkCode === "seki") {
      if (latitude === null) throw new Error(`${record.name}: needs a position to tell Sequoia from Kings Canyon`);
      parkId = isKingsCanyon(latitude) ? "kica" : "sequ";
    }
    campground.run(
      id, parkId!, record.name, record.description.trim() || null, latitude, longitude,
      siteCount(record.campsites.totalSites), siteCount(record.numberOfSitesReservable), siteCount(record.numberOfSitesFirstComeFirstServe),
      record.reservationUrl || null, record.operatingHours[0]?.description.trim() || null,
      yesNo(record.amenities.potableWater), yesNo(record.amenities.showers),
    );
    openMonths(record).forEach((status, index) => month.run(id, index + 1, status));
  }
}

function addAlerts(db: DatabaseSync, records: NpsSnapshot["alerts"]): void {
  const alert = db.prepare("INSERT INTO alert VALUES (?, ?, ?, ?, ?, ?, ?, 'nps-api')");
  for (const record of records) for (const parkId of parksForCode(db, record.parkCode)) {
    const { alert_id, category, title, description, url } = toNotice(record);
    alert.run(alert_id, parkId, category, title, description, url, record.lastIndexedDate.slice(0, 10) || null);
  }
}

function addThingsToDo(db: DatabaseSync, records: NpsSnapshot["thingstodo"]): void {
  const thing = db.prepare("INSERT INTO thing_to_do VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'nps-api')");
  const place = db.prepare("INSERT OR IGNORE INTO thing_park VALUES (?, ?)");
  const tag = db.prepare("INSERT OR IGNORE INTO thing_tag VALUES (?, ?, ?)");
  const known = new Set(npsApiCodes());
  for (const record of records) {
    const id = record.id.toLowerCase();
    const minutes = durationMinutes(record.duration);
    thing.run(id, record.title, record.shortDescription.trim(), record.url, minutes?.[0] ?? null, minutes?.[1] ?? null,
      record.arePetsPermitted === "true" ? "yes" : "no", record.isReservationRequired === "true" ? "yes" : "no");
    // Some activities also belong to sites that are not national parks.
    for (const { parkCode } of record.relatedParks) if (known.has(parkCode)) for (const parkId of parksForCode(db, parkCode)) place.run(id, parkId);
    for (const { name } of record.activities) tag.run(id, "activity", name);
    for (const season of record.season ?? []) tag.run(id, "season", season);
  }
}

/** Sequoia and Kings Canyon share one list here too. */
function addStampPlaces(db: DatabaseSync, records: NonNullable<NpsSnapshot["stamps"]>): void {
  const insert = db.prepare("INSERT INTO stamp_place VALUES (?, ?, ?, 'nps-api')");
  for (const code of npsApiCodes()) for (const { place_id, name } of stampPlaces(records, code)) {
    const parkId = code === "seki" ? (isKingsCanyonStamp(name) ? "kica" : "sequ") : parksForCode(db, code)[0]!;
    insert.run(place_id, parkId, name);
  }
}

function addSpecies(db: DatabaseSync, snapshot: SpeciesSnapshot) {
  const lists = Object.entries(snapshot.parks).map(([code, list]) => ({ code, rows: list.map(toSpecies) }));
  const rows = lists.flatMap((list) => list.rows);
  // "Pygmy-Owl" and "Pygmy Owl" are one name: every park gets the spelling used most.
  const plainName = (name: string) => name.toLowerCase().replace(/[-\s]/g, "");
  const spellings = new Map([...Map.groupBy(rows.flatMap((row) => row.commonNames), plainName)].map(([key, names]) => [key, mostCommon(names)!]));

  const bySpecies = Map.groupBy(rows, (row) => speciesId(row.scientificName));
  const insertSpecies = db.prepare("INSERT INTO species VALUES (?, ?, ?, ?, ?, ?)");
  const insertName = db.prepare("INSERT OR IGNORE INTO species_name VALUES (?, ?)");
  const insertSearch = db.prepare("INSERT INTO species_search VALUES (?, ?)");
  for (const [id, group] of bySpecies) {
    const scientific = mostCommon(group.map((row) => row.scientificName))!;
    const names = group.flatMap((row) => row.commonNames.map((name) => spellings.get(plainName(name))!));
    insertSpecies.run(
      id, scientific, COMMON_NAME_FIXES[id] ?? mostCommon(names), mostCommon(group.map((row) => row.category))!,
      mostCommon(group.flatMap((row) => row.order ?? [])), mostCommon(group.flatMap((row) => row.family ?? [])),
    );
    const distinct = [...new Set(names)];
    for (const name of distinct) insertName.run(id, name);
    insertSearch.run(id, [scientific, ...distinct].join(" | "));
  }

  const parksWith = db.prepare("SELECT park_id FROM park WHERE nps_api_code = ?");
  const insertPark = db.prepare("INSERT INTO park_species VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'nps-species')");
  let kept = 0;
  for (const { code, rows: list } of lists) {
    const parkIds = parksWith.all(code).map((park) => String(park.park_id));
    if (!parkIds.length) throw new Error(`The species lists name an unknown park: ${code}`);
    const strongest = new Map<string, SpeciesRow>();
    for (const row of list) {
      const id = speciesId(row.scientificName);
      const existing = strongest.get(id);
      strongest.set(id, existing ? strongerRecord(existing, row) : row);
    }
    kept += strongest.size;
    for (const [id, row] of strongest) {
      for (const parkId of parkIds) insertPark.run(parkId, id, row.presence, row.nativeness, row.abundance, row.conservation, row.seasonality, parkIds.length > 1 ? 1 : 0);
    }
  }
  return { sourceRows: rows.length, mergedDuplicates: rows.length - kept };
}

function count(db: DatabaseSync, sql: string): number {
  return (db.prepare(sql).get() as { n: number }).n;
}

function totals(db: DatabaseSync) {
  return {
    parks: count(db, "SELECT count(*) n FROM park"),
    profiles: count(db, "SELECT count(*) n FROM park_profile"),
    campgrounds: count(db, "SELECT count(*) n FROM campground"),
    campsites: count(db, "SELECT count(*) n FROM campsite"),
    alerts: count(db, "SELECT count(DISTINCT alert_id) n FROM alert"),
    thingsToDo: count(db, "SELECT count(*) n FROM thing_to_do"),
    speciesPhotos: count(db, "SELECT count(*) n FROM species_image"),
    speciesSounds: count(db, "SELECT count(*) n FROM species_sound"),
    stampPlaces: count(db, "SELECT count(*) n FROM stamp_place"),
    species: count(db, "SELECT count(*) n FROM species"),
    parkSpecies: count(db, "SELECT count(*) n FROM park_species"),
    present: count(db, "SELECT count(*) n FROM park_species WHERE presence = 'present'"),
  };
}

function verify(db: DatabaseSync, report: BuildReport): void {
  const problems: string[] = [];
  if (report.parks !== PARK_COUNT) problems.push(`expected ${PARK_COUNT} parks, found ${report.parks}`);
  const noState = count(db, "SELECT count(*) n FROM park WHERE park_id NOT IN (SELECT park_id FROM park_state)");
  if (noState) problems.push(`${noState} parks have no state`);
  const without = (db.prepare("SELECT park_id FROM park WHERE park_id NOT IN (SELECT park_id FROM park_species) ORDER BY park_id").all() as { park_id: string }[]).map((r) => r.park_id).filter((id) => !MAY_HAVE_NO_SPECIES.has(id));
  if (without.length) problems.push(`parks without species: ${without.join(", ")}`);
  if (db.prepare("PRAGMA foreign_key_check").all().length) problems.push("broken foreign keys");
  if (problems.length) throw new Error(`Facts build failed checks: ${problems.join("; ")}`);
}

import type { DatabaseSync } from "node:sqlite";

import type { LifeGroup, OpenStatus, SpeciesCategory, TimedEntry, TriState } from "../vocab.ts";
import type { Outline } from "./boundaries.ts";
import type { LifePhoto } from "./life.ts";
import { LIFE_GROUP } from "./life.ts";
import { byUrgency, type Notice } from "./notices.ts";

export type { Outline };

/** What the site's pages read. The AI tools have their own, smaller answers in src/tools. */
export type ParkCard = {
  id: string;
  name: string;
  states: string[];
  latitude: number;
  longitude: number;
  acres: number;
  established_on: string;
  /** Null when NPS gives no description, as it does for a few parks. */
  summary: string | null;
  photo: LifePhoto | null;
  activities: string[];
  /** Whether any campground is open, month by month. Null when NPS lists no campground. */
  camping: OpenStatus[] | null;
  has_tree: boolean;
};

export type Campground = {
  campground_id: string;
  name: string;
  latitude: number | null;
  longitude: number | null;
  sites_total: number | null;
  sites_reservable: number | null;
  sites_first_come: number | null;
  reservation_url: string | null;
  season_note: string | null;
  potable_water: TriState;
  showers: TriState;
  months: OpenStatus[];
};

export type ThingToDo = {
  thing_id: string;
  title: string;
  summary: string;
  url: string;
  minutes_min: number | null;
  minutes_max: number | null;
  pets_allowed: "yes" | "no";
  reservation_required: "yes" | "no";
  activities: string[];
};

export type ParkPage = ParkCard & {
  profile: { description: string; weather: string | null; url: string; vehicle_fee_usd: number | null; timed_entry: TimedEntry; timed_entry_note: string | null } | null;
  photos: LifePhoto[];
  fees: { title: string; amount_usd: number; description: string | null }[];
  alerts: Notice[];
  nps_code: string;
  campgrounds: Campground[];
  things: ThingToDo[];
  /** Where a passport can be stamped. */
  stamp_places: { place_id: string; name: string }[];
  wildlife: { group: LifeGroup; species: number }[];
  outline: Outline | null;
  nps_checked_on: string | null;
};

/** The best answer any campground gives: one open campground means a family can camp. */
export function parkCamping(campgrounds: OpenStatus[][]): OpenStatus[] | null {
  if (!campgrounds.length) return null;
  const order: OpenStatus[] = ["open", "part", "unknown", "closed"];
  return Array.from({ length: 12 }, (_, month) => order.find((status) => campgrounds.some((months) => months[month] === status))!);
}

const MONTHS = `(SELECT json_group_array(status ORDER BY month) FROM campground_month m WHERE m.campground_id = c.campground_id)`;
const PHOTOS = "SELECT url, alt_text alt, credit FROM park_image WHERE park_id = ? AND free_to_use = 1 ORDER BY position";

export function parkCards(db: DatabaseSync): ParkCard[] {
  const rows = db.prepare(
    `SELECT p.park_id id, p.name, p.latitude, p.longitude, p.acres, p.established_on, NULLIF(f.summary, '') summary,
            (SELECT json_group_array(state) FROM park_state s WHERE s.park_id = p.park_id) states,
            (SELECT json_group_array(activity) FROM park_activity a WHERE a.park_id = p.park_id) activities,
            (SELECT json_group_array(json(${MONTHS})) FROM campground c WHERE c.park_id = p.park_id) months,
            EXISTS (SELECT 1 FROM park_species ps WHERE ps.park_id = p.park_id AND ps.presence = 'present') has_tree
       FROM park p LEFT JOIN park_profile f USING (park_id) ORDER BY p.name`,
  ).all() as any[];
  const photo = db.prepare(`${PHOTOS} LIMIT 1`);
  return rows.map(({ states, activities, months, has_tree, ...row }) => ({
    ...row, states: JSON.parse(states), activities: JSON.parse(activities),
    camping: parkCamping(JSON.parse(months)), has_tree: has_tree === 1,
    photo: (photo.get(row.id) as LifePhoto | undefined) ?? null,
  }));
}

export function parkPage(db: DatabaseSync, card: ParkCard): ParkPage {
  const all = (sql: string) => db.prepare(sql).all(card.id) as any[];
  const wildlife = new Map<LifeGroup, number>();
  for (const { category, n } of all("SELECT category, count(*) n FROM park_species JOIN species USING (species_id) WHERE park_id = ? AND presence = 'present' GROUP BY 1") as { category: SpeciesCategory; n: number }[]) {
    wildlife.set(LIFE_GROUP[category], (wildlife.get(LIFE_GROUP[category]) ?? 0) + n);
  }
  const outline = all("SELECT outline FROM park_boundary WHERE park_id = ?")[0];
  return {
    ...card,
    profile: all("SELECT description, weather, url, vehicle_fee_usd, timed_entry, timed_entry_note FROM park_profile WHERE park_id = ?")[0] ?? null,
    photos: all(PHOTOS),
    fees: all("SELECT title, amount_usd, description FROM park_fee WHERE park_id = ? ORDER BY position"),
    alerts: (all("SELECT alert_id, category, title, description, url FROM alert WHERE park_id = ?") as Notice[]).sort(byUrgency),
    nps_code: all("SELECT nps_api_code FROM park WHERE park_id = ?")[0].nps_api_code,
    campgrounds: all(
      `SELECT c.campground_id, c.name, c.latitude, c.longitude, c.sites_total, c.sites_reservable, c.sites_first_come,
              c.reservation_url, c.season_note, c.potable_water, c.showers, ${MONTHS} months
         FROM campground c WHERE c.park_id = ? ORDER BY c.sites_total DESC NULLS LAST, c.name`,
    ).map((row) => ({ ...row, months: JSON.parse(row.months) })),
    things: all(
      `SELECT t.thing_id, t.title, t.summary, t.url, t.minutes_min, t.minutes_max, t.pets_allowed, t.reservation_required,
              (SELECT json_group_array(value) FROM thing_tag g WHERE g.thing_id = t.thing_id AND g.kind = 'activity') activities
         FROM thing_to_do t JOIN thing_park tp USING (thing_id) WHERE tp.park_id = ? ORDER BY t.title`,
    ).map((row) => ({ ...row, activities: JSON.parse(row.activities) })),
    stamp_places: all("SELECT place_id, name FROM stamp_place WHERE park_id = ? ORDER BY name COLLATE NOCASE"),
    wildlife: [...wildlife].map(([group, species]) => ({ group, species })).sort((a, b) => b.species - a.species),
    outline: outline ? JSON.parse(outline.outline) : null,
    nps_checked_on: (db.prepare("SELECT fetched_on FROM source WHERE source_id = 'nps-api'").get() as { fetched_on: string } | undefined)?.fetched_on ?? null,
  };
}

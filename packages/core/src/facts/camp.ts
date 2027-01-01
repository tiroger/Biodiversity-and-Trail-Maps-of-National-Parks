import type { DatabaseSync } from "node:sqlite";

import type { OpenStatus, TriState } from "../vocab.ts";
import type { SiteKind } from "./campsites.ts";

/** A campground on the map of them all. Arrays have one entry for each month. */
export type Camp = {
  id: string; park_id: string; name: string; longitude: number; latitude: number; sites: number | null; book: string | null;
  open: OpenStatus[];
  /** Percent of last year's nights that were booked, and how many days ahead half of them were. Null where that is not known, or never came. */
  taken: (number | null)[]; half: (number | null)[];
  /** Whether there are single sites to look at. */
  plots: boolean;
};
export type CampMonth = { taken: number; half: number | null; again: number; late: number; gone: number[] };
export type Campsite = {
  id: string; name: string; loop: string | null; kind: SiteKind; at: [longitude: number, latitude: number] | null; people: number | null; vehicle: number | null;
  shade: TriState; electric: TriState; campfire: TriState; pets: TriState; accessible: boolean; reservable: boolean; photo: { url: string; credit: string | null } | null;
  /** By month: nights it could be booked, nights it was, how many days ahead the usual one went, and nights that opened up again. */
  months: Record<number, [open: number, taken: number, ahead: number | null, again: number]>;
};
/** One campground with its sites. */
export type CampPlan = { id: string; months: Record<number, CampMonth>; sites: Campsite[] };

export function camps(db: DatabaseSync): Camp[] {
  const rows = db.prepare(
    `SELECT c.campground_id id, c.park_id, c.name, c.sites_total sites, c.reservation_url book,
            coalesce((SELECT avg(longitude) FROM campsite s WHERE s.campground_id = c.campground_id), c.longitude) longitude,
            coalesce((SELECT avg(latitude) FROM campsite s WHERE s.campground_id = c.campground_id), c.latitude) latitude,
            (SELECT json_group_array(status ORDER BY month) FROM campground_month m WHERE m.campground_id = c.campground_id) open,
            (SELECT json_group_array(json_array(month, round(100.0 * nights_taken / nights_open), half_gone)) FROM campground_booking b WHERE b.campground_id = c.campground_id) booked,
            EXISTS (SELECT 1 FROM campsite s WHERE s.campground_id = c.campground_id) plots
       FROM campground c WHERE c.latitude IS NOT NULL ORDER BY c.sites_total DESC NULLS LAST, c.name`,
  ).all() as any[];
  return rows.map(({ open, booked, plots, ...row }) => {
    const byMonth = new Map((JSON.parse(booked) as [number, number, number | null][]).map(([month, ...rest]) => [month, rest]));
    const of = (part: 0 | 1) => Array.from({ length: 12 }, (_, i) => byMonth.get(i + 1)?.[part] ?? null);
    return { ...row, open: JSON.parse(open), taken: of(0), half: of(1), plots: plots === 1 };
  });
}

export function campPlan(db: DatabaseSync, id: string): CampPlan {
  const all = (sql: string): any[] => db.prepare(sql).all(id);
  const months = new Map<string, Campsite["months"]>();
  for (const { site_id, month, nights_open, nights_taken, days_ahead, nights_again } of all("SELECT m.* FROM campsite_month m JOIN campsite USING (site_id) WHERE campground_id = ?")) {
    months.set(site_id, { ...months.get(site_id), [month]: [nights_open, nights_taken, days_ahead, nights_again] });
  }
  return {
    id,
    months: Object.fromEntries(all("SELECT * FROM campground_booking WHERE campground_id = ?").map((row) =>
      [row.month, { taken: Math.round((100 * row.nights_taken) / row.nights_open), half: row.half_gone, again: row.again_percent, late: row.late_percent, gone: JSON.parse(row.gone) }])),
    sites: all("SELECT * FROM campsite WHERE campground_id = ? ORDER BY rowid").map((row): Campsite => ({
      id: row.site_id, name: row.name, loop: row.loop, kind: row.kind, at: row.latitude === null ? null : [row.longitude, row.latitude], people: row.people_max, vehicle: row.vehicle_ft,
      shade: row.shade, electric: row.electric, campfire: row.campfire, pets: row.pets, accessible: row.accessible === 1, reservable: row.reservable === 1,
      photo: row.photo_url && { url: row.photo_url, credit: row.photo_credit }, months: months.get(row.site_id) ?? {},
    })),
  };
}

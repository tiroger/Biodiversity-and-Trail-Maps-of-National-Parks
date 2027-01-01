import { z } from "zod";

import { ofType } from "../family/records.ts";
import { all, defineTool, resolvePark, sourcesFor } from "./shared.ts";

const SECTIONS = ["description", "fees", "activities", "months", "campgrounds", "trails", "stamp_places", "alerts", "wildlife_summary"] as const;

export const parkDetails = defineTool({
  name: "park_details",
  description: "Read about one park. Always returns its summary, vehicle fee, timed-entry reservations and, where the family's journal is known, their visit dates. Ask for only the extra sections needed.",
  input: z.strictObject({
    park: z.string().describe("Park ID or name."),
    sections: z.array(z.enum(SECTIONS)).default([]),
  }),
  run(input, { facts, family }) {
    const { park_id } = resolvePark(facts, input.park);
    const rows = <T extends object>(sql: string) => all<T & { source_id?: string }>(facts, sql, park_id);
    const sources = new Set(["park-list"]);
    const notes: string[] = [];
    const [park] = rows<Record<string, unknown>>(
      `SELECT p.park_id, p.name, p.acres, p.established_on, f.summary, f.url, f.vehicle_fee_usd,
              coalesce(f.timed_entry, 'unknown') timed_entry, f.timed_entry_note, f.source_id
         FROM park p LEFT JOIN park_profile f USING (park_id) WHERE p.park_id = ?`);
    if (park!.source_id) sources.add(park!.source_id);
    else notes.push("No NPS description, fee or timed-entry data has been imported for this park.");

    const queries: Record<(typeof SECTIONS)[number], string> = {
      description: "SELECT description, weather, source_id FROM park_profile WHERE park_id = ?",
      fees: "SELECT title, amount_usd, description, source_id FROM park_fee WHERE park_id = ? ORDER BY position",
      activities: "SELECT activity, source_id FROM park_activity WHERE park_id = ? ORDER BY activity",
      months: "SELECT month, rating, reason, source_id FROM park_month WHERE park_id = ? ORDER BY month",
      campgrounds: `SELECT campground_id, name, sites_total, sites_reservable, sites_first_come, reservation_url, season_note, potable_water, showers, source_id,
                           (SELECT group_concat(month) FROM campground_month m WHERE m.campground_id = c.campground_id AND status = 'open') open_months,
                           (SELECT group_concat(month) FROM campground_month m WHERE m.campground_id = c.campground_id AND status = 'part') part_open_months,
                           (SELECT group_concat(month) FROM campground_month m WHERE m.campground_id = c.campground_id AND status = 'unknown') unknown_months
                      FROM campground c WHERE park_id = ? ORDER BY name`,
      trails: "SELECT trail_id, name, distance_miles, elevation_gain_ft, difficulty, kid_friendly, source_id FROM trail WHERE park_id = ? ORDER BY distance_miles, name LIMIT 40",
      stamp_places: "SELECT place_id, name, source_id FROM stamp_place WHERE park_id = ? ORDER BY name",
      alerts: "SELECT category, title, description, url, indexed_on, source_id FROM alert WHERE park_id = ? ORDER BY indexed_on DESC",
      wildlife_summary: `SELECT category, count(*) species_present, min(source_id) source_id
                           FROM park_species JOIN species USING (species_id) WHERE park_id = ? AND presence = 'present' GROUP BY category ORDER BY 2 DESC`,
    };
    const sections: Record<string, unknown[]> = {};
    for (const section of input.sections) {
      sections[section] = rows<object>(queries[section]).map(({ source_id, ...row }) => {
        if (source_id) sources.add(source_id);
        return row;
      });
      if (!sections[section]!.length) notes.push(`No ${section.replace("_", " ")} data is available for this park; that does not mean there are none.`);
    }
    const { source_id: _, ...summary } = park!;
    const visits = ofType(family, "visit").filter((visit) => visit.park_id === park_id).map(({ start_on, end_on }) => ({ start_on, end_on }));
    return { park: summary, ...(family.length && { family_visits: visits }), ...sections, notes, sources: sourcesFor(facts, sources) };
  },
});

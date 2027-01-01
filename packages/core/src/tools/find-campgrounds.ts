import type { SQLInputValue } from "node:sqlite";
import { z } from "zod";

import { siteFilter, siteNeeds } from "./find-campsites.ts";
import { all, defineTool, milesBetween, resolvePark, sourcesFor, ToolInputError } from "./shared.ts";

/** Parks where families camp in winter: coasts, islands and low deserts. Chosen by hand, because the facts hold no climate. */
const MILD_IN_WINTER = new Set(["bibe", "bisc", "chis", "deva", "drto", "ever", "havo", "jotr", "npsa", "sagu", "viis"]);

export const findCampgrounds = defineTool({
  name: "find_campgrounds",
  description:
    "Compare campgrounds across all the national parks for one month: how full they were last year, how early they went, and how far they are from a place. " +
    "Use it when the family has not chosen a park, or asks where there is room. For single sites in one park, use find_campsites. " +
    "Distances are straight lines. This never says what is free now.",
  input: z.strictObject({
    month: z.int().min(1).max(12).describe("The month of the stay."),
    parks: z.array(z.string()).optional().describe("Park IDs or names. Omit for all parks."),
    states: z.array(z.string().length(2)).optional().describe("Two-letter codes; a park in any of them matches."),
    near: z.strictObject({ latitude: z.number(), longitude: z.number() }).optional().describe("The position of a town or place the family named, to measure from."),
    max_miles: z.number().positive().optional().describe("Largest straight-line distance. Needs near."),
    ...siteNeeds,
    bookable: z.boolean().optional().describe("true for campgrounds with sites to book, false for those that are first come, first served or need a permit."),
    showers: z.boolean().optional().describe("true to require showers."),
    drinking_water: z.boolean().optional().describe("true to require drinking water."),
    sort: z.enum(["room", "distance"]).default("room").describe("room: the emptiest last year first."),
    limit: z.int().min(1).max(20).default(10),
  }),
  run(input, { facts }) {
    if (!input.near && (input.max_miles || input.sort === "distance")) throw new ToolInputError("Give near to measure distance.");
    const fit = siteFilter(input);
    const where = ["m.status <> 'closed'"];
    const params: SQLInputValue[] = [];
    const filter = (test: string, ...values: SQLInputValue[]) => { where.push(test); params.push(...values); };
    if (input.parks?.length) filter("c.park_id IN (SELECT value FROM json_each(?))", JSON.stringify(input.parks.map((park) => resolvePark(facts, park).park_id)));
    if (input.states?.length) filter("EXISTS (SELECT 1 FROM park_state s WHERE s.park_id = c.park_id AND s.state IN (SELECT upper(value) FROM json_each(?)))", JSON.stringify(input.states));
    if (input.showers) filter("c.showers = 'yes'");
    if (input.drinking_water) filter("c.potable_water = 'yes'");

    type Row = { campground_id: string; park_id: string; latitude: number | null; longitude: number | null; listed: number; sites_that_fit: number; percent_booked: number | null };
    const rows = all<Row>(facts,
      `SELECT c.campground_id, c.name campground, p.park_id, p.name park, coalesce(c.latitude, p.latitude) latitude, coalesce(c.longitude, p.longitude) longitude,
              c.sites_total, m.status open_this_month, c.showers, c.potable_water drinking_water,
              round(100.0 * b.nights_taken / b.nights_open) percent_booked, b.half_gone half_booked_days_ahead, b.again_percent percent_opened_up_again,
              (SELECT count(*) FROM campsite s WHERE s.campground_id = c.campground_id) listed,
              (SELECT count(*) FROM campsite s WHERE s.campground_id = c.campground_id AND ${fit.where}) sites_that_fit
         FROM campground c JOIN park p USING (park_id) JOIN campground_month m ON m.campground_id = c.campground_id AND m.month = ?
              LEFT JOIN campground_booking b ON b.campground_id = c.campground_id AND b.month = m.month
        WHERE ${where.join(" AND ")} ORDER BY b.nights_open IS NULL, 1.0 * b.nights_taken / b.nights_open, c.name`, ...fit.params, input.month, ...params);

    // A campground without listed sites says nothing about shade or power, so it only matches when nothing of the kind is asked.
    const plain = input.camping_in === "tent" && !fit.unsure.length && !input.accessible;
    let found = rows
      .filter(({ listed, sites_that_fit }) => (listed ? sites_that_fit > 0 && input.bookable !== false : plain && input.bookable !== true))
      .map(({ latitude, longitude, listed, sites_that_fit, ...row }) => ({
        ...row, sites_that_fit: listed ? sites_that_fit : null,
        straight_line_miles: input.near && latitude !== null && longitude !== null ? Math.round(milesBetween(input.near, { latitude, longitude })) : null,
      }));
    if (input.max_miles) found = found.filter(({ straight_line_miles }) => straight_line_miles !== null && straight_line_miles <= input.max_miles!);
    const winter = [12, 1, 2].includes(input.month);
    if (winter && input.sort === "room") found.sort((a, b) => Number(MILD_IN_WINTER.has(b.park_id)) - Number(MILD_IN_WINTER.has(a.park_id)));
    if (input.sort === "distance") found.sort((a, b) => a.straight_line_miles! - b.straight_line_miles!);

    const notes = ["Booking figures are from last year. They show chances, not what is free now."];
    if (winter) notes.push("Nights are cold in winter in every park without mild_in_winter.");
    if (found.some(({ percent_booked }) => percent_booked === null)) notes.push("Without percent_booked there were no bookings that month: first come, first served, a permit, or not open to book.");
    if (fit.unsure.length) notes.push("Sites that do not say whether they have what was asked could not match.");
    return { total: found.length, campgrounds: found.slice(0, input.limit).map((row) => (winter ? { ...row, mild_in_winter: MILD_IN_WINTER.has(row.park_id) } : row)), notes, sources: sourcesFor(facts, ["recreation-gov", "nps-api"]) };
  },
});

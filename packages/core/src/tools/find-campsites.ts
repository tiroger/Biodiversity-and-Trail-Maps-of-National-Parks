import type { SQLInputValue } from "node:sqlite";
import { z } from "zod";

import { all, defineTool, resolvePark, sourcesFor, ToolInputError } from "./shared.ts";

/** Kinds of site each way of camping can use. */
const FITS = { tent: ["any", "tent", "walk_in"], rv: ["any", "rv"], cabin: ["cabin"], group: ["group"] } as const;

/** What a family can ask of a campsite. */
export const siteNeeds = {
  camping_in: z.enum(["tent", "rv", "cabin", "group"]).default("tent").describe("group: sites for about 9 people or more. Most others take 6 to 8."),
  vehicle_ft: z.int().positive().optional().describe("Length of the RV or trailer."),
  people: z.int().positive().optional(),
  shade: z.boolean().optional().describe("true to require shade."),
  electric: z.boolean().optional().describe("true to require an electric hookup."),
  pets: z.boolean().optional().describe("true to require that pets are allowed."),
  accessible: z.boolean().optional().describe("true only if somebody in the family needs an accessible site. These are kept for people who do, and are left out otherwise."),
};
type Needs = z.infer<z.ZodObject<typeof siteNeeds>>;

/** The same as SQL for `campsite s`. `unsure` counts sites that say nothing about what was asked. */
export function siteFilter(input: Needs): { where: string; params: SQLInputValue[]; unsure: string[] } {
  const where = ["s.reservable = 1", `s.kind IN (${FITS[input.camping_in].map(() => "?").join(", ")})`, `s.accessible = ${input.accessible ? 1 : 0}`];
  const params: SQLInputValue[] = [...FITS[input.camping_in]];
  const unsure: string[] = [];
  const need = (test: string, unknown: string, label: string, ...values: SQLInputValue[]) => { where.push(test); params.push(...values); unsure.push(`count(CASE WHEN ${unknown} THEN 1 END) "${label}"`); };
  if (input.vehicle_ft) need("s.vehicle_ft >= ?", "vehicle_ft IS NULL", "vehicle length", input.vehicle_ft);
  if (input.people) need("s.people_max >= ?", "people_max IS NULL", "number of people", input.people);
  if (input.shade) need("s.shade = 'yes'", "shade = 'unknown'", "shade");
  if (input.electric) need("s.electric = 'yes'", "electric = 'unknown'", "electricity");
  if (input.pets) need("s.pets = 'yes'", "pets = 'unknown'", "pets");
  return { where: where.join(" AND "), params, unsure };
}

export const findCampsites = defineTool({
  name: "find_campsites",
  description:
    "Find campsites in one park that suit a family, with how last year's bookings of them went: how many days ahead they were usually taken, and how often they opened up again after a cancellation. " +
    "The best chances come first. This never says which sites are free now: nobody can know that here, so always send the family to the book link for their dates.",
  input: z.strictObject({
    park: z.string().describe("Park ID or name."),
    month: z.int().min(1).max(12).describe("The month of the stay. Chances depend on it."),
    campground: z.string().optional().describe("Part of a campground's name."),
    ...siteNeeds,
    limit: z.int().min(1).max(20).optional().describe("Sites to return for each campground. Without it, 6 for a campground that is named, and otherwise 3."),
  }),
  run(input, { facts }) {
    const park = resolvePark(facts, input.park);
    type Ground = { campground_id: string; name: string; about: string | null; reservation_url: string | null; status: string; sites: number };
    const grounds = all<Ground>(facts,
      `SELECT c.campground_id, c.name, c.reservation_url, substr(c.description, 1, 600) about, m.status, (SELECT count(*) FROM campsite s WHERE s.campground_id = c.campground_id) sites
         FROM campground c JOIN campground_month m ON m.campground_id = c.campground_id AND m.month = ?
        WHERE c.park_id = ? AND (? IS NULL OR instr(lower(c.name), lower(?))) ORDER BY c.name`, input.month, park.park_id, input.campground ?? null, input.campground ?? null);
    if (input.campground && !grounds.length) throw new ToolInputError(`${park.name} has no campground called "${input.campground}".`);

    const { where, params, unsure } = siteFilter(input);
    const notes = ["Booking figures are from last year. They show chances, not which sites are free now."];
    const gaps = unsure.length ? all<Record<string, number>>(facts, `SELECT ${unsure.join(", ")} FROM campsite WHERE campground_id IN (SELECT campground_id FROM campground WHERE park_id = ?)`, park.park_id)[0]! : {};
    for (const [label, sites] of Object.entries(gaps)) if (sites) notes.push(`${sites} sites in this park do not say anything about ${label} and could not match.`);

    notes.push("The sites listed are the easiest to get, and not typical of their campground: last_year is about the whole campground. Where no sites are listed, nobody booked any that month.");
    const unfit: string[] = [];
    const found = grounds.filter(({ sites }) => sites > 0).flatMap((ground) => {
      const sites = all<{ site_id: string }>(facts,
        `SELECT s.site_id, s.name, s.loop, s.kind, s.people_max, s.vehicle_ft, s.shade, s.electric, s.pets,
                m.nights_open, m.nights_taken, m.days_ahead usually_booked_days_ahead, m.nights_again nights_opened_up_again
           FROM campsite s LEFT JOIN campsite_month m ON m.site_id = s.site_id AND m.month = ? WHERE s.campground_id = ? AND ${where}
          ORDER BY m.nights_open IS NULL, coalesce(m.days_ahead, -1), 1.0 * m.nights_taken / m.nights_open, m.nights_again DESC, s.rowid`, input.month, ground.campground_id, ...params);
      if (!sites.length) { unfit.push(ground.name); return []; }
      const booking = all(facts, "SELECT round(100.0 * nights_taken / nights_open) percent_booked, half_gone half_booked_days_ahead, again_percent percent_opened_up_again, late_percent percent_last_booked_in_final_week FROM campground_booking WHERE campground_id = ? AND month = ?", ground.campground_id, input.month)[0];
      return [{
        campground_id: ground.campground_id, campground: ground.name, about: ground.about, open_this_month: ground.status, last_year: booking ?? null, sites_that_fit: sites.length,
        // Without bookings that month its sites cannot be booked then, so only the campground is worth naming.
        sites: (booking ? sites : []).slice(0, input.limit ?? (input.campground ? 6 : 3)).map((site) => ({ ...site, book: `https://www.recreation.gov/camping/campsites/${site.site_id}` })),
      }];
    });
    if (unfit.length) notes.push(`These campgrounds have sites, but none that fits what was asked: ${unfit.join(", ")}.`);
    const other = grounds.filter(({ sites }) => !sites).map(({ campground_id, name, status, reservation_url }) => ({ campground_id, campground: name, open_this_month: status, book: reservation_url }));
    if (other.length) notes.push("other_campgrounds have no single sites listed here. Without a book link they are first come, first served, or need a permit: read the park's page.");
    return { park: park.name, month: input.month, campgrounds: found, other_campgrounds: other, notes, sources: sourcesFor(facts, ["recreation-gov", "nps-api"]) };
  },
});

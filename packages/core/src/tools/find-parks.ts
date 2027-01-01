import type { SQLInputValue } from "node:sqlite";
import { z } from "zod";

import { ofType } from "../family/records.ts";
import { SPECIES_CATEGORY, TIMED_ENTRY } from "../vocab.ts";
import { ToolInputError, all, defineTool, milesBetween, resolveMember, resolvePark, sourcesFor, visitedParkIds } from "./shared.ts";

const month = z.int().min(1).max(12);

export const findParks = defineTool({
  name: "find_parks",
  description:
    "Find national parks that meet every filter given. Use it for any question about which or how many parks. " +
    "Distances are straight lines, not driving distances. The notes say when a filter left parks out because their data is unknown.",
  input: z.strictObject({
    states: z.array(z.string().length(2)).optional().describe("Two-letter codes; a park in any of them matches."),
    visited: z.boolean().optional().describe("true for parks already visited, false for parks not yet visited."),
    member: z.string().optional().describe("Nickname. Makes visited and on_wishlist apply to this person, not the whole family."),
    on_wishlist: z.boolean().optional(),
    near_park: z.string().optional().describe("Measure distance from this park. Omit to measure from home."),
    max_miles: z.number().positive().optional().describe("Largest straight-line distance."),
    activity: z.string().optional().describe("An NPS activity, e.g. Stargazing or Biking."),
    max_vehicle_fee_usd: z.number().nonnegative().optional(),
    timed_entry: z.enum(TIMED_ENTRY).optional().describe("Where a timed-entry reservation is needed. unknown means NPS lists none, which is not a promise."),
    good_in_month: month.optional().describe("Month, 1 to 12, rated best or good for a visit."),
    camping_open_in_month: month.optional().describe("Month, 1 to 12, with at least one campground known to be open for all or part of it."),
    easy_trail: z.boolean().optional().describe("true to require at least one trail rated easy."),
    max_trail_miles: z.number().positive().optional().describe("With easy_trail, the longest the easy trail may be."),
    count_species: z.enum(["all", ...SPECIES_CATEGORY]).optional().describe("Adds species_recorded: how many kinds of this group are on each park's list."),
    sort: z.enum(["name", "distance", "acres", "established", "species"]).default("name").describe("species needs count_species."),
    order: z.enum(["asc", "desc"]).default("asc"),
    limit: z.int().min(1).max(64).default(20),
  }),
  run(input, { facts, family }) {
    const where: string[] = [];
    const params: SQLInputValue[] = [];
    const notes: string[] = [];
    const sources = new Set(["park-list"]);
    const member = input.member ? resolveMember(family, input.member) : undefined;
    const filter = (sql: string, ...values: SQLInputValue[]) => { where.push(sql); params.push(...values); };
    const missing = (sql: string, what: string) => {
      const { n } = all<{ n: number }>(facts, `SELECT count(*) n FROM park p WHERE NOT EXISTS (${sql})`)[0]!;
      if (n) notes.push(`${n} of 64 parks have no ${what} data and could not match.`);
    };

    if (input.states?.length) filter("EXISTS (SELECT 1 FROM park_state s WHERE s.park_id = p.park_id AND s.state IN (SELECT upper(value) FROM json_each(?)))", JSON.stringify(input.states));
    if (input.activity) {
      filter("EXISTS (SELECT 1 FROM park_activity a WHERE a.park_id = p.park_id AND a.activity = ? COLLATE NOCASE)", input.activity);
      missing("SELECT 1 FROM park_activity a WHERE a.park_id = p.park_id", "activity");
    }
    if (input.max_vehicle_fee_usd !== undefined) {
      filter("f.vehicle_fee_usd <= ?", input.max_vehicle_fee_usd);
      missing("SELECT 1 FROM park_profile f WHERE f.park_id = p.park_id AND f.vehicle_fee_usd IS NOT NULL", "vehicle fee");
    }
    if (input.timed_entry) filter("coalesce(f.timed_entry, 'unknown') = ?", input.timed_entry);
    if (input.good_in_month) {
      filter("EXISTS (SELECT 1 FROM park_month m WHERE m.park_id = p.park_id AND m.month = ? AND m.rating IN ('best', 'good'))", input.good_in_month);
      missing("SELECT 1 FROM park_month m WHERE m.park_id = p.park_id AND m.rating <> 'unknown'", "best-month");
    }
    if (input.camping_open_in_month) {
      filter("EXISTS (SELECT 1 FROM campground c JOIN campground_month cm USING (campground_id) WHERE c.park_id = p.park_id AND cm.month = ? AND cm.status IN ('open', 'part'))", input.camping_open_in_month);
      // One open campground settles it; otherwise every campground must be known to be closed.
      missing(`SELECT 1 FROM campground c JOIN campground_month cm USING (campground_id) WHERE c.park_id = p.park_id AND cm.month = ${input.camping_open_in_month}
                GROUP BY c.park_id HAVING max(cm.status IN ('open', 'part')) OR NOT max(cm.status = 'unknown')`, "clear campground season");
    }
    if (input.max_trail_miles !== undefined && !input.easy_trail) throw new ToolInputError("max_trail_miles needs easy_trail: true.");
    if (input.easy_trail) {
      filter("EXISTS (SELECT 1 FROM trail t WHERE t.park_id = p.park_id AND t.difficulty = 'easy' AND (? IS NULL OR t.distance_miles <= ?))", input.max_trail_miles ?? null, input.max_trail_miles ?? null);
      missing("SELECT 1 FROM trail t WHERE t.park_id = p.park_id AND t.difficulty <> 'unknown'", "trail difficulty");
    }

    type Row = { park_id: string; name: string; states: string; latitude: number; longitude: number; acres: number; established_on: string; vehicle_fee_usd: number | null; timed_entry: string | null; profile_source: string | null };
    let rows = all<Row>(facts,
      `SELECT p.park_id, p.name, (SELECT group_concat(state, ', ') FROM park_state s WHERE s.park_id = p.park_id) states,
              p.latitude, p.longitude, p.acres, p.established_on, f.vehicle_fee_usd, f.timed_entry, f.source_id profile_source
         FROM park p LEFT JOIN park_profile f USING (park_id)
        ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY p.name`, ...params);

    const visited = visitedParkIds(family, member?.id);
    const wished = new Set(ofType(family, "wishlist_item").filter((item) => !member || item.member_id === member.id).map((item) => item.park_id));
    if (input.visited !== undefined) rows = rows.filter((row) => visited.has(row.park_id) === input.visited);
    if (input.on_wishlist !== undefined) rows = rows.filter((row) => wished.has(row.park_id) === input.on_wishlist);

    let origin = ofType(family, "settings")[0]?.home ?? null;
    let excluded: string | null = null;
    if (input.near_park) {
      excluded = resolvePark(facts, input.near_park).park_id;
      origin = all<{ latitude: number; longitude: number }>(facts, "SELECT latitude, longitude FROM park WHERE park_id = ?", excluded)[0]!;
    }
    if (!origin && (input.max_miles || input.sort === "distance")) throw new ToolInputError("No home is set, so give near_park to measure distance.");
    let found = rows.filter((row) => row.park_id !== excluded).map(({ latitude, longitude, profile_source, ...row }) => {
      if (profile_source) sources.add(profile_source);
      return {
        ...row,
        timed_entry: row.timed_entry ?? "unknown",
        visited: visited.has(row.park_id),
        on_wishlist: wished.has(row.park_id),
        straight_line_miles: origin ? Math.round(milesBetween(origin, { latitude, longitude })) : null,
      };
    });
    if (input.max_miles) found = found.filter((row) => row.straight_line_miles! <= input.max_miles!);

    const kinds = new Map<string, number>();
    if (input.count_species) {
      for (const { park_id, n } of all<{ park_id: string; n: number }>(facts,
        `SELECT park_id, count(DISTINCT coalesce(s.common_name, s.scientific_name)) n FROM park_species JOIN species s USING (species_id)
          WHERE presence = 'present' AND (? = 'all' OR category = ?) GROUP BY park_id`, input.count_species, input.count_species)) kinds.set(park_id, n);
      const unlisted = all(facts, "SELECT 1 FROM park p WHERE NOT EXISTS (SELECT 1 FROM park_species ps WHERE ps.park_id = p.park_id)").length;
      notes.push(`species_recorded counts what has been recorded, and some parks have looked much harder than others.${unlisted ? ` ${unlisted} of 64 parks have no list, shown as null.` : ""}`);
      sources.add("nps-species");
    } else if (input.sort === "species") throw new ToolInputError("Sorting by species needs count_species.");
    const counted = found.map((row) => ({ ...row, ...(input.count_species && { species_recorded: kinds.get(row.park_id) ?? null }) }));

    const direction = input.order === "asc" ? 1 : -1;
    const value = { name: "name", distance: "straight_line_miles", acres: "acres", established: "established_on", species: "species_recorded" } as const;
    const key = value[input.sort];
    // Unknown comes last, whichever way it is sorted.
    counted.sort((a, b) => (a[key] == null || b[key] == null ? Number(a[key] == null) - Number(b[key] == null) : (a[key]! < b[key]! ? -1 : a[key]! > b[key]! ? 1 : 0) * direction));
    return { total: counted.length, parks: counted.slice(0, input.limit), notes, sources: sourcesFor(facts, sources) };
  },
});

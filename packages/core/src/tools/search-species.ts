import type { SQLInputValue } from "node:sqlite";
import { z } from "zod";

import { ofType } from "../family/records.ts";
import { ABUNDANCE, type Abundance, CONSERVATION, SPECIES_CATEGORY } from "../vocab.ts";
import { ToolInputError, all, defineTool, resolvePark, sourcesFor } from "./shared.ts";

/** For so many species, every park is named. */
const FEW = 4;
const SOME = 5;

export const searchSpecies = defineTool({
  name: "search_species",
  description:
    "Search the parks' species lists: where an animal or plant lives, or what lives in a park. Only confirmed records are returned. " +
    "Rows with the same common name are combined, because parks file one animal under different scientific names. " +
    "Without a name, the well-known and common ones come first. Everyday words find more than full names: bear, orchid, owl.",
  input: z.strictObject({
    name: z.string().min(2).optional().describe("Common or scientific name, e.g. grizzly bear."),
    park: z.string().optional().describe("Park ID or name."),
    category: z.enum(SPECIES_CATEGORY).optional(),
    abundance: z.array(z.enum(ABUNDANCE)).optional(),
    conservation: z.array(z.enum(CONSERVATION)).optional(),
    seen_by_family: z.boolean().optional(),
    limit: z.int().min(1).max(50).default(20),
  }),
  run(input, { facts, family }) {
    if (!input.name && !input.park) throw new ToolInputError("Give a species name, a park, or both.");
    const where = ["ps.presence = 'present'"];
    const params: SQLInputValue[] = [];
    if (input.name) {
      const words = input.name.match(/[\p{L}\p{N}]+/gu);
      if (!words) throw new ToolInputError("The name has no letters to search for.");
      where.push("s.species_id IN (SELECT species_id FROM species_search WHERE names MATCH ?)");
      params.push(words.map((word) => `"${word}"`).join(" AND "));
    }
    const park = input.park ? resolvePark(facts, input.park) : null;
    if (park) { where.push("ps.park_id = ?"); params.push(park.park_id); }
    if (input.category) { where.push("s.category = ?"); params.push(input.category); }
    if (input.abundance?.length) { where.push("ps.abundance IN (SELECT value FROM json_each(?))"); params.push(JSON.stringify(input.abundance)); }
    if (input.conservation?.length) { where.push("ps.conservation IN (SELECT value FROM json_each(?))"); params.push(JSON.stringify(input.conservation)); }

    type Row = { species_id: string; scientific_name: string; common_name: string | null; category: string; park_id: string; park: string; abundance: string; conservation: string; nativeness: string; shared_list: number; photo: number; sound: number };
    const rows = all<Row>(facts,
      `SELECT s.species_id, s.scientific_name, s.common_name, s.category, p.park_id, p.name park, ps.abundance, ps.conservation, ps.nativeness, ps.shared_list,
              EXISTS (SELECT 1 FROM species_image i WHERE i.species_id = s.species_id) photo, EXISTS (SELECT 1 FROM species_sound a WHERE a.species_id = s.species_id) sound
         FROM park_species ps JOIN species s USING (species_id) JOIN park p USING (park_id)
        WHERE ${where.join(" AND ")} ORDER BY s.common_name IS NULL, s.common_name, s.scientific_name, p.name`, ...params);

    const seen = new Set(ofType(family, "sighting").flatMap((sighting) => sighting.species_id ?? []));
    const groups = [...Map.groupBy(rows, (row) => `${row.category}:${row.common_name ?? row.scientific_name}`).values()].map((group) => ({
      species_ids: [...new Set(group.map((row) => row.species_id))],
      common_name: group[0]!.common_name,
      scientific_names: [...new Set(group.map((row) => row.scientific_name))],
      category: group[0]!.category,
      has_photo: group.some(({ photo }) => photo), can_be_heard: group.some(({ sound }) => sound),
      seen_by_family: group.some((row) => seen.has(row.species_id)),
      parks: [...Map.groupBy(group, (row) => row.park_id).values()].map(([row]) => ({ park_id: row!.park_id, name: row!.park, abundance: row!.abundance, conservation: row!.conservation, ...(row!.nativeness === "not_native" && { not_native: true }) })),
    })).filter((group) => input.seen_by_family === undefined || group.seen_by_family === input.seen_by_family);

    // A park's list starts with microbes and mosses nobody knows. What people can see and hear is more use.
    const rank = (group: (typeof groups)[number]) => Number(group.common_name !== null) * 8 + Number(group.can_be_heard) * 2 + Number(group.has_photo) * 4 - Math.min(...group.parks.map(({ abundance }) => ABUNDANCE.indexOf(abundance as Abundance)));
    if (!input.name) groups.sort((a, b) => rank(b) - rank(a));
    const shown = groups.slice(0, input.limit);
    const notes = [] as string[];
    if (shown.length > FEW) notes.push(`With more than ${FEW} species, at most ${SOME} parks are named for each. parks_total counts them all.`);
    const covered = (id: string) => all(facts, "SELECT 1 FROM park_species WHERE park_id = ? LIMIT 1", id).length > 0;
    if (park && !covered(park.park_id)) notes.push(`${park.name} has no species list, so an empty result says nothing about it.`);
    if (!park) {
      const { n } = all<{ n: number }>(facts, "SELECT count(*) n FROM park WHERE park_id NOT IN (SELECT park_id FROM park_species)")[0]!;
      notes.push(`${n} of 64 parks have no species list and cannot appear.`);
    }
    if (rows.some((row) => row.shared_list)) notes.push("Sequoia and Kings Canyon share one species list.");
    return { total: groups.length, species: shown.map((group) => ({ ...group, parks_total: group.parks.length, parks: shown.length > FEW ? group.parks.slice(0, SOME) : group.parks })), notes, sources: sourcesFor(facts, ["nps-species"]) };
  },
});

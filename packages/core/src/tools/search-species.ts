import type { SQLInputValue } from "node:sqlite";
import { z } from "zod";

import { ofType } from "../family/records.ts";
import { ABUNDANCE, CONSERVATION, SPECIES_CATEGORY } from "../vocab.ts";
import { ToolInputError, all, defineTool, resolvePark, sourcesFor } from "./shared.ts";

export const searchSpecies = defineTool({
  name: "search_species",
  description:
    "Search the parks' species lists: where an animal or plant lives, or what lives in a park. Only confirmed records are returned. " +
    "Rows with the same common name are combined, because parks file one animal under different scientific names.",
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

    type Row = { species_id: string; scientific_name: string; common_name: string | null; category: string; park_id: string; park: string; abundance: string; conservation: string; shared_list: number };
    const rows = all<Row>(facts,
      `SELECT s.species_id, s.scientific_name, s.common_name, s.category, p.park_id, p.name park, ps.abundance, ps.conservation, ps.shared_list
         FROM park_species ps JOIN species s USING (species_id) JOIN park p USING (park_id)
        WHERE ${where.join(" AND ")} ORDER BY s.common_name IS NULL, s.common_name, s.scientific_name, p.name`, ...params);

    const seen = new Set(ofType(family, "sighting").flatMap((sighting) => sighting.species_id ?? []));
    const groups = [...Map.groupBy(rows, (row) => `${row.category}:${row.common_name ?? row.scientific_name}`).values()].map((group) => ({
      species_ids: [...new Set(group.map((row) => row.species_id))],
      common_name: group[0]!.common_name,
      scientific_names: [...new Set(group.map((row) => row.scientific_name))],
      category: group[0]!.category,
      seen_by_family: group.some((row) => seen.has(row.species_id)),
      parks: [...Map.groupBy(group, (row) => row.park_id).values()].map(([row]) => ({ park_id: row!.park_id, name: row!.park, abundance: row!.abundance, conservation: row!.conservation })),
    })).filter((group) => input.seen_by_family === undefined || group.seen_by_family === input.seen_by_family);

    const notes = ["Species lists are from 2019."];
    const covered = (id: string) => all(facts, "SELECT 1 FROM park_species WHERE park_id = ? LIMIT 1", id).length > 0;
    if (park && !covered(park.park_id)) notes.push(`${park.name} has no species list, so an empty result says nothing about it.`);
    if (!park) {
      const { n } = all<{ n: number }>(facts, "SELECT count(*) n FROM park WHERE park_id NOT IN (SELECT park_id FROM park_species)")[0]!;
      notes.push(`${n} of 64 parks have no species list and cannot appear.`);
    }
    if (rows.some((row) => row.shared_list)) notes.push("Sequoia and Kings Canyon share one species list.");
    return { total: groups.length, species: groups.slice(0, input.limit), notes, sources: sourcesFor(facts, ["species-2019"]) };
  },
});

import { parse } from "csv-parse/sync";

import type { Abundance, Conservation, Nativeness, Presence, SpeciesCategory } from "../vocab.ts";

export type SpeciesRow = {
  parkName: string;
  category: SpeciesCategory;
  order: string | null;
  family: string | null;
  scientificName: string;
  commonNames: string[];
  presence: Presence;
  nativeness: Nativeness;
  abundance: Abundance;
  conservation: Conservation;
  seasonality: string | null;
};

const RECORD_STATUS = new Set(["Approved", "In Review"]);

const PRESENCE_BY_LABEL: Record<string, Presence> = {
  Present: "present",
  "Not Confirmed": "unconfirmed",
  "Not Present (Historical Report)": "historical",
  "Not Present (False Report)": "false_report",
  "Not Present": "absent",
  "": "unknown",
};
const NATIVENESS_BY_LABEL: Record<string, Nativeness> = {
  Native: "native", "Not Native": "not_native", Unknown: "unknown", "": "unknown",
};
const ABUNDANCE_BY_LABEL: Record<string, Abundance> = {
  Abundant: "abundant", Common: "common", Uncommon: "uncommon",
  Occasional: "occasional", Rare: "rare", Unknown: "unknown", "": "unknown",
};
const CONSERVATION_BY_LABEL: Record<string, Conservation> = {
  Endangered: "endangered", Threatened: "threatened",
  "Proposed Endangered": "proposed_endangered", "Proposed Threatened": "proposed_threatened",
  "Species of Concern": "species_of_concern", "In Recovery": "in_recovery",
  "Under Review": "under_review", Extinct: "extinct", "": "none_listed",
};
const CATEGORY_BY_LABEL: Record<string, SpeciesCategory> = {
  Mammal: "mammal", Bird: "bird", Reptile: "reptile", Amphibian: "amphibian", Fish: "fish",
  Insect: "insect", "Spider/Scorpion": "spider_scorpion", "Crab/Lobster/Shrimp": "crab_lobster_shrimp",
  "Slug/Snail": "slug_snail", Invertebrate: "invertebrate", "Vascular Plant": "vascular_plant",
  "Nonvascular Plant": "nonvascular_plant", Fungi: "fungi", Algae: "algae",
};

function lookup<T>(table: Record<string, T>, value: string, field: string, id: string): T {
  const found = table[value];
  if (found === undefined) throw new Error(`${id}: unexpected ${field} "${value}"`);
  return found;
}

/**
 * The source has rows where an unquoted comma pushed every later column one to
 * the right. Two shapes exist, and both can be undone exactly:
 *   - a second common name sits in Record Status;
 *   - the scientific name was split, so its second half sits in Common Names
 *     and the literal "None" sits in Record Status.
 * Anything else is an error, not a guess.
 */
export function repairShift(cells: string[]): { cells: string[]; repaired: boolean } {
  if (RECORD_STATUS.has(cells[7]!)) return { cells, repaired: false };
  if (!RECORD_STATUS.has(cells[8]!)) throw new Error(`${cells[0]}: unrecognised column layout`);
  const splitName = cells[7] === "None" && cells[5]!.endsWith(" ");
  const head = splitName
    ? [...cells.slice(0, 5), `${cells[5]!.trim()} ${cells[6]!.trim()}`, ""]
    : [...cells.slice(0, 6), `${cells[6]}, ${cells[7]!.trim()}`];
  return { cells: [...head, ...cells.slice(8), ""], repaired: true };
}

export function parseSpecies(csv: string): { rows: SpeciesRow[]; repaired: number } {
  const [, ...records] = parse(csv) as string[][];
  let repaired = 0;
  const rows = records.map((record) => {
    const fixed = repairShift(record);
    if (fixed.repaired) repaired += 1;
    const c = fixed.cells;
    const id = c[0]!;
    const scientificName = c[5]!.trim().replace(/\s+/g, " ");
    if (!scientificName) throw new Error(`${id}: no scientific name`);
    return {
      parkName: c[1]!,
      category: lookup(CATEGORY_BY_LABEL, c[2]!, "category", id),
      order: c[3]!.trim() || null,
      family: c[4]!.trim() || null,
      scientificName,
      commonNames: c[6]!.split(",").map((name) => name.trim()).filter((name) => name && name !== "None"),
      presence: lookup(PRESENCE_BY_LABEL, c[8]!, "occurrence", id),
      nativeness: lookup(NATIVENESS_BY_LABEL, c[9]!, "nativeness", id),
      abundance: lookup(ABUNDANCE_BY_LABEL, c[10]!, "abundance", id),
      seasonality: c[11]!.trim() || null,
      conservation: lookup(CONSERVATION_BY_LABEL, c[12]!, "conservation status", id),
    };
  });
  return { rows, repaired };
}

export function speciesId(scientificName: string): string {
  return scientificName
    .normalize("NFKD").replace(/\p{M}/gu, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

const PRESENCE_RANK: Presence[] = ["present", "unconfirmed", "historical", "unknown", "absent", "false_report"];

/** When a park lists a species twice, keep the strongest record. */
export function strongerRecord(a: SpeciesRow, b: SpeciesRow): SpeciesRow {
  const byPresence = PRESENCE_RANK.indexOf(a.presence) - PRESENCE_RANK.indexOf(b.presence);
  if (byPresence !== 0) return byPresence < 0 ? a : b;
  const known = (row: SpeciesRow) =>
    Number(row.abundance !== "unknown") + Number(row.nativeness !== "unknown") + Number(row.conservation !== "none_listed");
  return known(b) > known(a) ? b : a;
}

/** The most frequent value, first seen winning a tie. */
export function mostCommon<T>(values: Iterable<T>): T | null {
  const counts = new Map<T, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  let best: T | null = null;
  let bestCount = 0;
  for (const [value, count] of counts) if (count > bestCount) [best, bestCount] = [value, count];
  return best;
}

import type { Abundance, Conservation, Nativeness, Presence, SpeciesCategory } from "../vocab.ts";

/** The parts of an NPSpecies record this project uses. NPS leaves out what it does not know. */
export type NpsSpecies = {
  Category: string;
  Order?: string | null;
  Family?: string | null;
  ScientificName: string;
  CommonNames?: string | null;
  Occurrence?: string | null;
  OccurrenceTags?: string | null;
  Nativeness?: string | null;
  Abundance?: string | null;
  TEStatus?: string | null;
  NPSTags?: string | null;
};
/** One download of every park's list, by NPS API code. Sequoia and Kings Canyon share one. */
export type SpeciesSnapshot = { fetched_on: string; parks: Record<string, NpsSpecies[]> };

export type SpeciesRow = {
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

const PRESENCE_BY_LABEL: Record<string, Presence> = {
  Present: "present", "Probably Present": "probable", Unconfirmed: "unconfirmed", "Not In Park": "absent", "": "unknown",
};
const NATIVENESS_BY_LABEL: Record<string, Nativeness> = {
  Native: "native", "Non-native": "not_native", Unknown: "unknown", "": "unknown",
};
const ABUNDANCE_BY_LABEL: Record<string, Abundance> = {
  Abundant: "abundant", Common: "common", Uncommon: "uncommon",
  Occasional: "occasional", Rare: "rare", Unknown: "unknown", "": "unknown",
};
/**
 * Fish and Wildlife Service codes: https://ecos.fws.gov/ecp0/html/db-status.html
 * The most serious comes first, because one animal can have several.
 */
const CONSERVATION_BY_CODE: [Conservation, string[]][] = [
  ["extinct", ["D3A"]],
  ["endangered", ["E", "EmE", "AT", "EXPE", "EXPN"]], // The last two are groups released to bring an endangered animal back.
  ["threatened", ["T", "EmT", "AE", "AD"]],
  ["proposed_endangered", ["PE"]],
  ["proposed_threatened", ["PT", "PL"]],
  ["in_recovery", ["DM", "D3C"]],
  ["under_review", ["UR", "C"]],
  ["species_of_concern", ["SC", "SOC", "C2"]],
  // Looked at and not listed, listed by mistake, or protected only for looking like something else.
  ["none_listed", ["50", "NL", "RT", "SU", "M", "D3B", "DA", "DNS", "DO", "DP", "DR", "Unlist", "SAE", "SAT", "PSAE", "PSAT", "EmSAE", "EmSAT", "PEXPE", "PEXPN"]],
];
const CATEGORY_BY_LABEL: Record<string, SpeciesCategory> = {
  Mammal: "mammal", Bird: "bird", Reptile: "reptile", Amphibian: "amphibian", Fish: "fish",
  Insect: "insect", "Spider/Scorpion": "spider_scorpion", "Crab/Lobster/Shrimp": "crab_lobster_shrimp",
  "Slug/Snail": "slug_snail", "Other Non-vertebrates": "invertebrate", "Vascular Plant": "vascular_plant",
  "Non-vascular Plant": "nonvascular_plant", Fungi: "fungi", Chromista: "algae",
  Protozoa: "microbe", Bacteria: "microbe", Archaea: "microbe",
};
/** Tags that say when a bird or animal is there. The others are for park staff. */
const SEASONS = new Set(["Breeder", "Resident", "Migratory", "Vagrant", "Winter", "Summer"]);

function lookup<T>(table: Record<string, T>, value: string | null | undefined, field: string, name: string): T {
  const found = table[value ?? ""];
  if (found === undefined) throw new Error(`${name}: unexpected ${field} "${value}"`);
  return found;
}

const parts = (text: string | null | undefined, separator: string | RegExp): string[] => (text ?? "").split(separator).map((part) => part.trim()).filter(Boolean);

function conservation(codes: string[], name: string): Conservation {
  for (const code of codes) if (!CONSERVATION_BY_CODE.some(([, known]) => known.includes(code))) throw new Error(`${name}: unexpected conservation status "${code}"`);
  return CONSERVATION_BY_CODE.find(([, known]) => known.some((code) => codes.includes(code)))?.[0] ?? "none_listed";
}

/** Each park writes names its own way: "bald eagle", "Bald eagle", "BALD EAGLE". */
export function tidyName(name: string): string {
  const text = /\p{Ll}/u.test(name) ? name : name.toLowerCase();
  return text.replace(/\s+/g, " ").replace(/(^|[\s(])(\p{Ll})/gu, (_, before: string, letter: string) => before + letter.toUpperCase())
    .replace(/ (Of|The|And|Or|In|With)(?= )/g, (word) => word.toLowerCase());
}

/** Stops on a value it does not know, so that a change at NPS is noticed and not guessed at. */
export function toSpecies(record: NpsSpecies): SpeciesRow {
  const scientificName = record.ScientificName.trim().replace(/\s+/g, " ");
  if (!scientificName) throw new Error("NPS sent a species with no scientific name");
  const presence = lookup(PRESENCE_BY_LABEL, record.Occurrence, "occurrence", scientificName);
  const tags = parts(record.OccurrenceTags, ",");
  return {
    category: lookup(CATEGORY_BY_LABEL, record.Category, "category", scientificName),
    order: record.Order?.trim() || null,
    family: record.Family?.trim() || null,
    scientificName,
    commonNames: parts(record.CommonNames, /[,;]/).filter((name) => name !== "None").map(tidyName),
    presence: presence !== "absent" ? presence : tags.includes("Historical") ? "historical" : tags.includes("False Report") ? "false_report" : "absent",
    nativeness: lookup(NATIVENESS_BY_LABEL, record.Nativeness, "nativeness", scientificName),
    abundance: lookup(ABUNDANCE_BY_LABEL, record.Abundance, "abundance", scientificName),
    conservation: conservation(parts(record.TEStatus, ","), scientificName),
    seasonality: parts(record.NPSTags, /[,;]/).filter((tag) => SEASONS.has(tag)).join(", ") || null,
  };
}

const SERVICE = "https://irmaservices.nps.gov/NPSpecies/v3/rest/detaillist";
const CATEGORY_NUMBERS = Array.from({ length: 17 }, (_, index) => String(index + 1));
const KEPT = ["Category", "Order", "Family", "ScientificName", "CommonNames", "Occurrence", "OccurrenceTags", "Nativeness", "Abundance", "TEStatus", "NPSTags"] as const;

/** The service gives up on a long list after 20 seconds, but carries on preparing it, so asking again works. */
async function ask(path: string, attempts: number): Promise<NpsSpecies[] | null> {
  for (let attempt = 1; ; attempt++) {
    const response = await fetch(`${SERVICE}/${path}?format=json`, { headers: { "User-Agent": "species-list-import/1.0" }, signal: AbortSignal.timeout(60_000) }).catch(() => null);
    if (response?.ok) return ((await response.json()) as NpsSpecies[]).map((record) => Object.fromEntries(KEPT.flatMap((key) => (record[key] ? [[key, record[key]]] : []))) as NpsSpecies);
    if (response && response.status < 500 && response.status !== 429) throw new Error(`NPSpecies ${path} returned ${response.status}`);
    if (attempt === attempts) return null;
    await new Promise((resolve) => setTimeout(resolve, attempt * 5000));
  }
}

async function parkList(code: string): Promise<NpsSpecies[]> {
  const whole = await ask(code.toUpperCase(), 2);
  if (whole) return whole;
  const list: NpsSpecies[] = [];
  for (const category of CATEGORY_NUMBERS) {
    const some = await ask(`${code.toUpperCase()}/${category}`, 5);
    if (!some) throw new Error(`NPSpecies did not send ${code}, category ${category}`);
    list.push(...some);
  }
  return list;
}

/** Every park's list, or an error. Four at a time, to go easy on the service. */
export async function fetchSpecies(codes: string[]): Promise<SpeciesSnapshot> {
  const waiting = [...codes];
  const lists = new Map<string, NpsSpecies[]>();
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let code = waiting.shift(); code; code = waiting.shift()) lists.set(code, await parkList(code));
  }));
  return { fetched_on: new Date().toISOString().slice(0, 10), parks: Object.fromEntries(codes.map((code) => [code, lists.get(code)!])) };
}

/** Refuses a download that has lost half of a park's list. */
export function checkSpecies(before: SpeciesSnapshot | undefined, now: SpeciesSnapshot): void {
  for (const [code, list] of Object.entries(now.parks)) {
    const last = before?.parks[code]?.length ?? 0;
    if (list.length < last / 2) throw new Error(`NPSpecies sent ${list.length} species for ${code}. Last time there were ${last}.`);
    list.forEach(toSpecies);
  }
}

export function speciesId(scientificName: string): string {
  return scientificName
    .normalize("NFKD").replace(/\p{M}/gu, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

const PRESENCE_RANK: Presence[] = ["present", "probable", "unconfirmed", "historical", "unknown", "absent", "false_report"];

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

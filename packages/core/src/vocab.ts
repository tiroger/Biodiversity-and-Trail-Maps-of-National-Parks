/**
 * Controlled vocabularies shared by the importer, the site and the AI tools.
 * Every list that can be missing has an explicit "unknown", so a gap in the
 * data is never mistaken for a "no".
 */
export const TRI_STATE = ["yes", "no", "unknown"] as const;
export type TriState = (typeof TRI_STATE)[number];

export const PRESENCE = ["present", "unconfirmed", "historical", "absent", "false_report", "unknown"] as const;
export type Presence = (typeof PRESENCE)[number];

export const NATIVENESS = ["native", "not_native", "unknown"] as const;
export type Nativeness = (typeof NATIVENESS)[number];

export const ABUNDANCE = ["abundant", "common", "uncommon", "occasional", "rare", "unknown"] as const;
export type Abundance = (typeof ABUNDANCE)[number];

export const CONSERVATION = [
  "endangered", "threatened", "proposed_endangered", "proposed_threatened",
  "species_of_concern", "in_recovery", "under_review", "extinct", "none_listed",
] as const;
export type Conservation = (typeof CONSERVATION)[number];

export const SPECIES_CATEGORY = [
  "mammal", "bird", "reptile", "amphibian", "fish", "insect", "spider_scorpion",
  "crab_lobster_shrimp", "slug_snail", "invertebrate", "vascular_plant",
  "nonvascular_plant", "fungi", "algae",
] as const;
export type SpeciesCategory = (typeof SPECIES_CATEGORY)[number];

export const DIFFICULTY = ["easy", "moderate", "hard", "unknown"] as const;
export const MONTH_RATING = ["best", "good", "poor", "unknown"] as const;
export const OPEN_STATUS = ["open", "closed", "unknown"] as const;

export const AGE_BAND = ["under_5", "5_to_8", "9_to_12", "13_to_17", "adult"] as const;

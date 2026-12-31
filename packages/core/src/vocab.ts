/**
 * Controlled vocabularies shared by the importer, the site and the AI tools.
 * Every list that can be missing has an explicit "unknown", so a gap in the
 * data is never mistaken for a "no".
 */
export const TRI_STATE = ["yes", "no", "unknown"] as const;
export type TriState = (typeof TRI_STATE)[number];

export const PRESENCE = ["present", "probable", "unconfirmed", "historical", "absent", "false_report", "unknown"] as const;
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
  "nonvascular_plant", "fungi", "algae", "microbe",
] as const;
export type SpeciesCategory = (typeof SPECIES_CATEGORY)[number];

/** The branches children see on the tree of life. Also used as profile pictures. */
export const LIFE_GROUPS = ["fish", "birds", "mammals", "reptiles", "insects", "small", "plants", "fungi"] as const;
export type LifeGroup = (typeof LIFE_GROUPS)[number];

export const DIFFICULTY = ["easy", "moderate", "hard", "unknown"] as const;
export const MONTH_RATING = ["best", "good", "poor", "unknown"] as const;
/** "part" means open for only some of the month. */
export const OPEN_STATUS = ["open", "part", "closed", "unknown"] as const;
export type OpenStatus = (typeof OPEN_STATUS)[number];

/** Where a timed-entry reservation applies. NPS never says "none needed", so there is no "no". */
export const TIMED_ENTRY = ["whole_park", "some_places", "unknown"] as const;
export type TimedEntry = (typeof TIMED_ENTRY)[number];

export const SEASON = ["Winter", "Spring", "Summer", "Fall"] as const;

export const AGE_BAND = ["under_5", "5_to_7", "8_to_10", "11_to_13", "14_to_17", "adult"] as const;

import type { AskedPark, AskedSpecies, AskedThing } from "@parks/core/asked";
import type { Campsite } from "@parks/core/camp";
import { z } from "zod";

/** What a family can filter campsites by. The camp page shows the same as buttons. */
export const NEED_IDS = ["tent", "rv", "shade", "electric", "campfire", "pets", "accessible"] as const;
export type Need = (typeof NEED_IDS)[number];

/** A campground, and one of its sites when a single one was picked. Everything but the choice comes from the park facts. */
export type HelperPick = { camp: string; /** The campground's name and park. */ name: string; park: string; site: Pick<Campsite, "id" | "name" | "loop" | "months"> | null };
/** What Claude said, and what the page shows with it. Claude only names things; the rest comes from the park facts. */
export type HelperAnswer = { say: string; month: number | null; needs: Need[]; picks: HelperPick[]; species: AskedSpecies[]; parks: AskedPark[]; things: AskedThing[] };

export const LONGEST_QUESTION = 300;
/** Claude reads this much of what was asked before, so "and in winter?" has a meaning. */
export const MOST_BEFORE = 3;
export const LONGEST_SAY = 700;
export const Question = z.object({
  question: z.string().trim().min(2).max(LONGEST_QUESTION),
  /** What the page shows while they ask. */
  park: z.string().regex(/^[a-z]{4}$/).nullable(),
  month: z.int().min(1).max(12).nullable(),
  before: z.array(z.object({ question: z.string().max(LONGEST_QUESTION), say: z.string().max(LONGEST_SAY) })).max(MOST_BEFORE).default([]),
});
export type Question = z.infer<typeof Question>;

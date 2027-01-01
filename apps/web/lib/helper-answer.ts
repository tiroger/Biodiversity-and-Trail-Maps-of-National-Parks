import type { Campsite } from "@parks/core/camp";
import { z } from "zod";

/** What a family can filter campsites by. The camp page shows the same as buttons. */
export const NEED_IDS = ["tent", "rv", "shade", "electric", "campfire", "pets", "accessible"] as const;
export type Need = (typeof NEED_IDS)[number];

/** A campground, and one of its sites when a single one was picked. Everything but the choice comes from the park facts. */
export type HelperPick = { camp: string; site: Pick<Campsite, "id" | "name" | "loop" | "months"> | null };
export type HelperAnswer = { say: string; month: number | null; needs: Need[]; picks: HelperPick[] };

export const LONGEST_QUESTION = 300;
export const Question = z.object({
  question: z.string().trim().min(2).max(LONGEST_QUESTION),
  /** What the page shows while they ask. */
  park: z.string().regex(/^[a-z]{4}$/).nullable(),
  month: z.int().min(1).max(12).nullable(),
});
export type Question = z.infer<typeof Question>;

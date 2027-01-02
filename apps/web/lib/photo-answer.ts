import type { AskedSpecies } from "@parks/core/asked";
import { z } from "zod";

/** A small copy of a photo, and the park it was taken in. Where in the park stays on the phone. */
export const LookAt = z.object({
  /** A JPEG as base64. */
  photo: z.string().max(400_000).regex(/^\/9j\/[A-Za-z0-9+/]+={0,2}$/),
  park: z.string().regex(/^[a-z]{4}$/).nullable(),
  /** The same photo once more, because the model was still waking. */
  again: z.literal(true).optional(),
});
export type LookAt = z.infer<typeof LookAt>;

/** What may be in the photo, the likeliest first. */
export type Looked = { sure: boolean; species: AskedSpecies[] };
/** `waking`: the model had been asleep and is starting. The same photo can be sent again. `looked` is null when the photo could not be read. */
export type LookReply = { waking: true } | { looked: Looked | null };

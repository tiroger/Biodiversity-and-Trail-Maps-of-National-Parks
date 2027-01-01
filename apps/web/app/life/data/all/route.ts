import { allSpecies } from "@/lib/facts";

export const dynamic = "force-static";

/** Every species in every park, for the great tree. */
export const GET = () => Response.json(allSpecies());

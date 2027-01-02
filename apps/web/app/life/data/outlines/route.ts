import { outlines } from "@/lib/facts";

export const dynamic = "force-static";

/** Every park's outline, to find the park a photo was taken in. */
export const GET = () => Response.json(outlines());

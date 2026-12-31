import { allCodes } from "@/lib/facts";
import { noticesNow } from "@/lib/server/notices";

export const dynamic = "force-dynamic";

/** At home the site asks NPS itself. On AWS a job writes a file with this address every hour. */
export async function GET() {
  try {
    if (!process.env.NPS_API_KEY) throw new Error("NPS_API_KEY is not set");
    return Response.json(await noticesNow(allCodes(), process.env.NPS_API_KEY), { headers: { "Cache-Control": "public, max-age=60" } });
  } catch (error) {
    console.error("[notices]", error);
    return Response.json({ error: "unavailable" }, { status: 503 });
  }
}

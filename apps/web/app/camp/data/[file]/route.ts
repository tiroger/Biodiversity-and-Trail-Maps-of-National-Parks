import { allCamps, campOf } from "@/lib/facts";

export const dynamic = "force-static";
export const dynamicParams = false;
export const generateStaticParams = () => allCamps().filter(({ plots }) => plots).map(({ id }) => ({ file: `${id}.json` }));

/** One campground's sites and last year's bookings, written out once at build time. */
export async function GET(_: Request, { params }: { params: Promise<{ file: string }> }) {
  return Response.json(campOf((await params).file.replace(/\.json$/, "")));
}

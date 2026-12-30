import { speciesOf, treeParks } from "@/lib/facts";

export const dynamic = "force-static";
export const dynamicParams = false;
export const generateStaticParams = () => treeParks().map(({ id }) => ({ id }));

/** One park's species list, written out once at build time. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  return Response.json(speciesOf((await params).id));
}

import type { Metadata } from "next";

import { treeParks } from "@/lib/facts";
import { shortName } from "@/lib/format";

type Props = { params: Promise<{ id: string }> };
export const dynamicParams = false;
export const generateStaticParams = () => treeParks().map(({ id }) => ({ id }));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  return { title: `${shortName(treeParks().find((park) => park.id === id)!.name)}: tree of life` };
}

/** The layout shows the park's tree. */
export default function LifePage() { return null; }

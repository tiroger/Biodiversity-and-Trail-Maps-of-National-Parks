import "./life.css";

import type { Metadata } from "next";

import { LifeExplorer } from "@/components/LifeExplorer";
import { listsFrom, treeParks } from "@/lib/facts";
import { shortName } from "@/lib/format";
import { landMap } from "@/lib/layouts";

type Props = { params: Promise<{ id: string }> };
export const dynamicParams = false;
export const generateStaticParams = () => treeParks().map(({ id }) => ({ id }));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  return { title: `${shortName(treeParks().find((park) => park.id === id)!.name)}: tree of life` };
}

export default async function LifePage({ params }: Props) {
  const { land, place } = landMap(320, 200, 4);
  const parks = treeParks().map((park) => ({ id: park.id, name: park.name, species: park.species, photos: park.photos, color: park.color, ...place(park) }));
  return <LifeExplorer parks={parks} first={(await params).id} land={land} listsFrom={listsFrom()} />;
}

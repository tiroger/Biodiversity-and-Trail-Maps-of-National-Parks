import "./life.css";

import type { ReactNode } from "react";

import { LifeExplorer } from "@/components/LifeExplorer";
import { allKinds, listsFrom, treeless, treeParks } from "@/lib/facts";
import { landMap } from "@/lib/layouts";

/** The same tree stays on the screen from page to page, so that one park's can grow out of the great one. The pages only give the address and the title. */
export default function LifeLayout({ children }: { children: ReactNode }) {
  const { land, place } = landMap(320, 200, 4);
  const parks = treeParks().map((park) => ({ id: park.id, name: park.name, species: park.species, photos: park.photos, color: park.color, ...place(park) }));
  return <><LifeExplorer parks={parks} kinds={allKinds()} land={land} listsFrom={listsFrom()} bare={treeless()} />{children}</>;
}

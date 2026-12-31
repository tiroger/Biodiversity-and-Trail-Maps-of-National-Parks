import "./album.css";

import type { Metadata } from "next";

import { FamilyAlbum } from "@/components/FamilyAlbum";
import { exampleAlbum } from "@/lib/example";
import { allParks } from "@/lib/facts";
import { shortName } from "@/lib/format";
import { landMap } from "@/lib/layouts";
import { FRAME } from "@/lib/settle";

export const metadata: Metadata = { title: "Family album" };

/** The page itself holds only the example. The family's photos and names come from the family's own server after an adult has signed in. */
export default function Album() {
  const { land, insets, place } = landMap(FRAME.width, FRAME.height, 14);
  const parks = allParks().map((park) => ({ id: park.id, name: shortName(park.name), color: park.color, ...place(park) }));
  return <FamilyAlbum parks={parks} land={land} insets={insets} example={exampleAlbum()} />;
}

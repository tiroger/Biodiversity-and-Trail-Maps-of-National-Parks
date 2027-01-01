import "./camp.css";

import type { Metadata } from "next";

import { CampExplorer } from "@/components/CampExplorer";
import { allCamps, allParks } from "@/lib/facts";
import { shortName } from "@/lib/format";

export const metadata: Metadata = { title: "Camp" };

export default function CampPage() {
  const camps = allCamps();
  const withCamps = new Set(camps.map(({ park_id }) => park_id));
  const parks = allParks().map(({ id, name, color, longitude, latitude }) => ({ id, name: shortName(name), color, longitude, latitude }));
  return <CampExplorer parks={parks.filter(({ id }) => withCamps.has(id))} bare={parks.filter(({ id }) => !withCamps.has(id))} camps={camps} />;
}

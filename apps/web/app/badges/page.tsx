import "./badges.css";
import "../stamps.css";

import type { Metadata } from "next";

import { BadgeShelf } from "@/components/BadgeShelf";
import { allParks, onePark } from "@/lib/facts";
import { shortName } from "@/lib/format";
import { stampShape } from "@/lib/layouts";

export const metadata: Metadata = { title: "Badges" };
export default function Badges() { return <BadgeShelf parks={allParks().map(({ id, name, color }) => ({ id, name: shortName(name), color, shape: stampShape(onePark(id)!.outline) }))} />; }

import "./badges.css";

import type { Metadata } from "next";

import { BadgeShelf } from "@/components/BadgeShelf";

export const metadata: Metadata = { title: "Badges" };
export default function Badges() { return <BadgeShelf />; }

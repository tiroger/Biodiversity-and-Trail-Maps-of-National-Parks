"use client";

import Link from "next/link";
import type { CSSProperties } from "react";

import { count, dayName } from "@/lib/format";
import { useJournal } from "@/lib/journal";
import { chance, inked, Stamp, type StampPark } from "./Stamp";

const NOTHING_YET: StampPark = { id: "", name: "goes here", kind: "", shape: null, color: null };

/** One page with every stamp someone has, a little over each other, as in a real passport. */
export function Passport({ parks }: { parks: StampPark[] }) {
  const { stamps, photoStamps, person } = useJournal();
  const byId = new Map(parks.map((park) => [park.id, park]));
  const mine = [
    ...stamps.map(({ id, park_id, place_id, label, on }) => ({ id, park_id, place_id, label, on, link: `/parks/${park_id}#stamps` })),
    ...photoStamps.map(({ park_id, on }) => ({ id: park_id, park_id, place_id: park_id, label: null, on, link: `/album?park=${park_id}` })),
  ].filter((stamp) => byId.has(stamp.park_id)).toSorted((a, b) => (a.on < b.on ? -1 : a.on > b.on ? 1 : 0));
  return (
    <section className="passport paper" aria-labelledby="passport">
      <div className="heading"><h2 id="passport">{person ? `${person.nickname}'s passport` : "Passport"}</h2>{mine.length > 0 && <p>{count(mine.length, "stamp")} from {count(new Set(mine.map((stamp) => stamp.park_id)).size, "park")}</p>}</div>
      <ul className="stamps" style={{ "--many": Math.min(mine.length, 24) } as CSSProperties}>
        {mine.map((stamp) => {
          const park = byId.get(stamp.park_id)!;
          const label = stamp.label ?? park.name;
          const shift = { "--x": (chance(stamp.place_id, 4) - 0.5).toFixed(2), "--y": (chance(stamp.place_id, 5) - 0.5).toFixed(2) } as CSSProperties;
          return <li key={stamp.id} style={shift}><Link href={stamp.link} className="stamp inked" style={inked(label, park)} aria-label={stamp.label ? `${label}, ${park.name}, stamped on ${dayName(stamp.on)}` : `${label}, photos from ${dayName(stamp.on)}`}><Stamp place={label} park={stamp.label ? park : { ...park, name: park.kind }} on={stamp.on} /></Link></li>;
        })}
        {!mine.length && <li><Link href="/" className="stamp" style={inked("first", NOTHING_YET)} aria-label="Pick a park to stamp"><Stamp place="Your first stamp" park={NOTHING_YET} on={null} /></Link></li>}
      </ul>
    </section>
  );
}

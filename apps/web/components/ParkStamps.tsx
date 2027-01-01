"use client";

import Link from "next/link";
import { type CSSProperties, type ReactNode, useState } from "react";

import { dayName, stampDay, today } from "@/lib/format";
import { journal, useJournal } from "@/lib/journal";
import { Fold } from "./Fold";
import { inked, Stamp, type StampPark } from "./Stamp";

/** Where a stamp lands on the page, and how large it is, in hundredths of the page's width and height. */
export type Slot = { x: number; y: number; w: number };
type Place = { place_id: string; name: string };
const at = ({ x, y, w }: Slot) => ({ left: `${x}%`, top: `${y}%`, width: `${w}%` });

/** One page of the passport for this park, and the places that have a stamp for it. */
export function ParkStamps({ park, places, slots, children }: { park: StampPark; places: Place[]; /** For the places alone, and with one more for the park's own stamp. */ slots: [Slot[], Slot[]]; /** What is printed on the page. */ children: ReactNode }) {
  const { stamps, photoStamps } = useJournal();
  const own = photoStamps.find(({ park_id }) => park_id === park.id);
  const spots = slots[own ? 1 : 0];
  const [fresh, setFresh] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  /** The place under the pointer, so the page can show where its stamp will land. */
  const [near, setNear] = useState<string | null>(null);
  const mine = new Map(stamps.filter((stamp) => stamp.park_id === park.id).map((stamp) => [stamp.place_id, stamp]));
  // A stamp stays when the park closes its place.
  const all = [...places, ...[...mine.values()].filter(({ place_id }) => !places.some((place) => place.place_id === place_id)).map(({ place_id, label }) => ({ place_id, name: label }))];
  const press = (place: Place) => {
    if (mine.has(place.place_id)) return setOpen(open === place.place_id ? null : place.place_id);
    setOpen(null);
    journal.stamp(place, park.id, () => setFresh(place.place_id));
  };
  return (
    <div className="park-stamps">
      <div className="stamp-page" aria-hidden="true">
        {children}
        {own && <div className="slot" style={at(spots[0]!)}><div className="stamp inked" style={inked(park.name, park)}><Stamp place={park.name} park={{ ...park, name: park.kind }} on={own.on} /></div></div>}
        {all.map((place, i) => {
          const stamp = mine.get(place.place_id);
          const spot = spots[((own ? 1 : 0) + i) % spots.length]!;
          return (stamp || near === place.place_id) && (
            <div key={place.place_id} className={`slot ${stamp && fresh === place.place_id ? "fresh-ink" : ""}`} style={at(spot)}>
              <div className={`stamp ${stamp ? "inked" : ""}`} style={inked(place.name, park)} onClick={stamp && (() => press(place))}><Stamp key={stamp ? "ink" : "place"} place={place.name} park={park} on={stamp?.on ?? null} /></div>
            </div>
          );
        })}
      </div>
      <ul className="stamp-places" style={{ "--ink-hue": park.color?.hue ?? 262 } as CSSProperties}>
        {own && <li><Link href={`/album?park=${park.id}`} aria-label={`${park.name}, photos from ${dayName(own.on)}`}><span>{park.name}</span><span className="stamped-day">{stampDay(own.on)}</span></Link></li>}
        {all.map((place) => {
          const stamp = mine.get(place.place_id);
          const chosen = stamp && open === place.place_id;
          return (
            <li key={place.place_id}>
              <button type="button" aria-expanded={stamp && chosen} aria-label={stamp ? `${place.name}, stamped on ${dayName(stamp.on)}` : `Stamp ${place.name}`} onClick={() => press(place)}
                onPointerEnter={(event) => { if (event.pointerType === "mouse") setNear(place.place_id); }} onPointerLeave={() => setNear(null)}>
                <span>{place.name}</span><span className={stamp ? "stamped-day" : "press"}>{stamp ? stampDay(stamp.on) : "Stamp"}</span>
              </button>
              <Fold open={Boolean(chosen)}>
                {stamp && <div className="when">
                  <label>Stamped on <input type="date" required max={today()} value={stamp.on} onChange={(event) => { setFresh(null); journal.changeDay(stamp, event.currentTarget.value); }} /></label>
                  <button type="button" className="quiet" onClick={() => { setOpen(null); journal.takeBack(stamp); }}>Take it back</button>
                </div>}
              </Fold>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

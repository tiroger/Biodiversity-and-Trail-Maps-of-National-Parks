"use client";

import { photosOf } from "@parks/core/album";
import Link from "next/link";
import { useState } from "react";

import { count, dayName, daysName, today } from "@/lib/format";
import { journal, useJournal } from "@/lib/journal";
import { Fold } from "./Fold";

/** Been there, and want to go. */
export function ParkMarks({ parkId }: { parkId: string }) {
  const { person, visits, sightings, stamps, marks, records, stops } = useJournal();
  const [asking, setAsking] = useState(false);
  const [on, setOn] = useState("");
  const here = visits.filter((visit) => visit.park_id === parkId).sort((a, b) => (a.start_on < b.start_on ? 1 : -1));
  /** Visits that only the photos know of. */
  const seen = stops.filter((stop) => stop.park_id === parkId && !stop.visit).toReversed();
  const wanted = marks.want.has(parkId);
  return (
    <div className="marks">
      <div className="actions">
        <button type="button" className="sun" aria-expanded={asking} onClick={() => { setOn(today()); setAsking(!asking); }}>{here.length || seen.length ? "Add another visit" : "I have been here"}</button>
        <button type="button" className="outline" aria-pressed={wanted} onClick={() => journal.wish(parkId)}>{wanted ? "On my wishlist" : "I want to go"}</button>
      </div>
      <Fold open={asking}>
        <form className="when" onSubmit={(event) => { event.preventDefault(); journal.visited(parkId, on); setAsking(false); }}>
          <label>When? <input type="date" required max={today()} value={on} onChange={(event) => setOn(event.currentTarget.value)} /></label>
          <button className="quiet" type="submit">Save visit</button>
        </form>
      </Fold>
      {here.length + seen.length > 0 && (
        <ul className="visits">
          {seen.map((stop) => <li key={stop.key} className="unfold"><span>You were here on {daysName(stop.start_on, stop.end_on)}</span><Link href={`/album?visit=new-${stop.key}`}>See the photos</Link></li>)}
          {here.map((visit) => {
            const finds = sightings.filter((sighting) => sighting.visit_id === visit.id).length;
            const inked = stamps.filter((stamp) => stamp.visit_id === visit.id).length;
            const did = [finds && count(finds, "find"), inked && count(inked, "stamp")].filter(Boolean).join(" and ");
            const photos = photosOf(records, visit.id).length;
            return (
              <li key={visit.id} className="unfold">
                <span>{person?.nickname} was here on {dayName(visit.start_on)}{visit.end_on !== visit.start_on && ` to ${dayName(visit.end_on)}`}{did && `, with ${did}`}</span>
                {photos > 0 && <Link href={`/album?visit=${visit.id}`}>See your {count(photos, "photo")}</Link>}
                {!did && !photos && <button className="quiet" type="button" onClick={() => journal.forgetVisit(visit)}>Remove</button>}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

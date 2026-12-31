"use client";

import type { ThingToDo } from "@parks/core/site";
import { useState } from "react";

import { duration, webLink } from "@/lib/format";

const FILTERS: { id: string; label: string; test: (thing: ThingToDo) => boolean }[] = [
  { id: "short", label: "Under 2 hours", test: (thing) => thing.minutes_max !== null && thing.minutes_max <= 120 },
  { id: "hike", label: "Hikes", test: (thing) => thing.activities.some((name) => /hiking/i.test(name)) },
  { id: "ranger", label: "Junior Ranger", test: (thing) => thing.activities.some((name) => /junior ranger/i.test(name)) },
  { id: "wildlife", label: "Animals and birds", test: (thing) => thing.activities.some((name) => /wildlife|bird/i.test(name)) },
  { id: "pets", label: "Dogs welcome", test: (thing) => thing.pets_allowed === "yes" },
];
const FIRST = 9;

export function ThingsToDo({ things }: { things: ThingToDo[] }) {
  const [on, setOn] = useState<string[]>([]);
  const [all, setAll] = useState(false);
  const useful = FILTERS.filter((filter) => { const n = things.filter(filter.test).length; return n > 0 && n < things.length; });
  const matching = things.filter((thing) => useful.every((filter) => !on.includes(filter.id) || filter.test(thing)));
  const shown = all ? matching : matching.slice(0, FIRST);
  return (
    <>
      {useful.length > 0 && (
        <div className="chips" role="group" aria-label="Show only">
          {useful.map((filter) => (
            <button key={filter.id} type="button" className="quiet" aria-pressed={on.includes(filter.id)} onClick={() => setOn(on.includes(filter.id) ? on.filter((id) => id !== filter.id) : [...on, filter.id])}>{filter.label}</button>
          ))}
        </div>
      )}
      <p className="soft" role="status">{matching.length ? `${matching.length} thing${matching.length === 1 ? "" : "s"} to do.` : "Nothing matches all of those."}</p>
      <ul className="things">
        {shown.map((thing) => {
          const link = webLink(thing.url);
          const facts = [duration(thing.minutes_min, thing.minutes_max), thing.reservation_required === "yes" && "Needs a reservation", thing.pets_allowed === "yes" && "Dogs welcome"].filter(Boolean);
          return (
            <li key={thing.thing_id}>
              <h3>{link ? <a href={link} target="_blank" rel="noreferrer">{thing.title}</a> : thing.title}</h3>
              {facts.length > 0 && <p className="facts">{facts.join(". ")}.</p>}
              <p>{thing.summary}</p>
            </li>
          );
        })}
      </ul>
      {matching.length > FIRST && <button type="button" className="quiet" onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${matching.length}`}</button>}
    </>
  );
}

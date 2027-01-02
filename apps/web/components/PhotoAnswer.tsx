import Link from "next/link";

import { asking, type Shot } from "@/lib/asking";
import { lookFor } from "@/lib/chosen";
import { dayName, shortName, today } from "@/lib/format";
import type { HelperAnswer } from "@/lib/helper-answer";
import { journal, useJournal } from "@/lib/journal";
import { groupOf, titleOf } from "@/lib/life-names";
import { Icon, tint } from "./Icon";
import { Tick } from "./Tick";
import { Voice } from "./Voice";

export type ParkName = { id: string; name: string };

/** What is in the family's own photo: one name, or a few to choose from. */
export function PhotoAnswer({ photo, answer, near, parks }: { photo: Shot; answer: HelperAnswer; near: string | null; parks: ParkName[] }) {
  const { sightings } = useJournal();
  const species = answer.species.find(({ id }) => id === near) ?? answer.species[0]!;
  const park = parks.find(({ id }) => id === photo.park);
  const seen = park && sightings.find((entry) => entry.species_id === species.id && entry.park_id === park.id);
  const when = photo.on && dayName(photo.on);
  return (
    <>
      <div><p className="ask-asked">{photo.away ? "Not in a national park" : photo.proven && park ? [shortName(park.name), when].filter(Boolean).join(", ") : when}</p><h2 className="ask-says">{answer.say}</h2></div>
      {photo.settled ? (
        <>
          {species.sound && <div key={species.id} style={tint(groupOf(species.group).color)}><Voice sound={species.sound} onPlay={() => {}} /></div>}
          {!photo.proven && !photo.away && !seen && <select aria-label="Where was it?" value={photo.park ?? ""} onChange={(event) => asking.takenIn(event.currentTarget.value)}>
            <option value="" disabled>Where was it?</option>
            {parks.map(({ id, name }) => <option key={id} value={id}>{shortName(name)}</option>)}
          </select>}
          <div className="actions">
            {seen ? <span className="done"><Tick />Found</span> : park && <button type="button" className="sun" onClick={() => journal.saw(species, park.id, undefined, { on: photo.on ?? today(), proven: photo.proven })}>I saw it!</button>}
            {species.parks.length > 0 && <Link className="outline" href={`/life/${park && species.parks.includes(park.id) ? park.id : species.parks[0]}`} onClick={() => { lookFor(species.id); asking.close(); }}>On the tree</Link>}
            {!seen && answer.species.length > 1 && <button type="button" className="quiet" onClick={() => asking.settle(null)}>Not this one</button>}
          </div>
          {seen && !photo.on && <label>Seen on <input type="date" required max={today()} value={seen.on} onChange={(event) => journal.changeDay(seen, event.currentTarget.value)} /></label>}
        </>
      ) : (
        <ul className="look-rows">{answer.species.map((entry) => (
          <li key={entry.id}><button type="button" style={tint(groupOf(entry.group).color)} onClick={() => asking.settle(entry.id)}>
            {entry.picture ? <img src={entry.picture.url} alt="" className="arrives" /> : <span className="no-photo"><Icon name={entry.group} /></span>}
            <span>{titleOf(entry)}</span>
          </button></li>
        ))}</ul>
      )}
      <p className="credit">This can be wrong. Never touch or eat what you find.{!photo.settled && answer.species.some(({ picture }) => picture) && <> Photos: {answer.species.flatMap(({ id, picture }) => (picture ? [{ id, ...picture }] : [])).map(({ id, page, credit }, i) => <span key={id}>{i > 0 && "; "}<a href={page} target="_blank" rel="noreferrer">{credit}</a></span>)}</>}</p>
    </>
  );
}

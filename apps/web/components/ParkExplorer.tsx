"use client";

import type { OpenStatus } from "@parks/core/vocab";
import Link from "next/link";
import { type CSSProperties, type MouseEvent, useEffect, useMemo, useRef, useState, ViewTransition } from "react";

import { MONTHS, parkPhoto, parkPhotos, shortName, stateNames } from "@/lib/format";
import { useJournal } from "@/lib/journal";
import { calm } from "@/lib/grow";
import { useKept } from "@/lib/kept";
import type { Layout } from "@/lib/layouts";
import { ChosenPark, isSheet, type Pick, type Stage } from "./ChosenPark";
import { Tabs } from "./Tabs";
import { shade, type SiteColor, Tone } from "./Tone";
import { Wall } from "./Wall";

export type HomePark = {
  id: string; name: string; states: string[]; acres: number; established_on: string; summary: string | null; activities: string[];
  photo: { url: string; alt: string; credit: string } | null; color: SiteColor | null; camping: OpenStatus[] | null; layout: Layout;
};
type Shape = "map" | "size" | "age";
type Props = {
  parks: HomePark[];
  land: string;
  insets: { id: string; name: string; x: number; y: number; box: number; path: string }[];
  frame: { width: number; height: number };
  decades: { name: string; x: number }[];
  activities: { id: string; label: string }[];
};

const SHAPES: { id: Shape; label: string; note: string }[] = [
  { id: "map", label: "On the map", note: "Tap a park. Where they are close together, they have moved aside a little." },
  { id: "size", label: "By size", note: "The bigger the photo, the bigger the park. The smallest are drawn a little too large." },
  { id: "age", label: "By age", note: "Each tower is ten years of new parks. The first was in 1872." },
];
const idOf = (park: HomePark) => park.id;
const shadeOf = (park: HomePark) => shade(park.color);

export function ParkExplorer({ parks, land, insets, frame, decades, activities }: Props) {
  const { person, marks } = useJournal();
  const [shape, setShape] = useKept<Shape>("shape", "map");
  const [pick, setPick] = useKept<Pick>("pick", { id: "crla", from: null });
  const [stage, setStage] = useKept<Stage>("stage", "closed");
  const [name, setName] = useKept("name", "");
  const [month, setMonth] = useKept("month", "");
  const [activity, setActivity] = useKept("activity", "");
  const [mark, setMark] = useKept("mark", "");
  /** The park whose card was just followed, so its photo travels from the card and not from the panel. */
  const [leaving, setLeaving] = useState<string | null>(null);
  const top = useRef<HTMLDivElement>(null);
  const chosen = pick.id;

  const { matching, notes } = useMemo(() => {
    const wanted = name.trim().toLowerCase();
    const at = Number(month) - 1;
    const open = (park: HomePark) => park.camping?.[at] === "open" || park.camping?.[at] === "part";
    const rest = parks.filter((park) =>
      (!wanted || park.name.toLowerCase().includes(wanted) || stateNames(park.states).toLowerCase().includes(wanted)) &&
      (!activity || park.activities.includes(activity)) &&
      (!mark || (mark === "been" ? marks.been.has(park.id) : mark === "want" ? marks.want.has(park.id) : !marks.been.has(park.id))));
    const unsure = month ? rest.filter((park) => park.camping?.[at] === "unknown").length : 0;
    return {
      matching: new Set(rest.filter((park) => !month || open(park)).map((park) => park.id)),
      notes: unsure ? `${unsure} more ${unsure === 1 ? "park does" : "parks do"} not say clearly when ${unsure === 1 ? "its" : "their"} campgrounds open.` : "",
    };
  }, [parks, name, month, activity, mark, marks.been, marks.want]);

  const park = parks.find((entry) => entry.id === chosen)!;
  const filtered = name || month || activity || mark;

  function choose(id: string) {
    const tile = top.current!.querySelector(`[data-park="${id}"]`)!;
    setPick({ id, from: tile });
    if (stage === "closed") setStage("peek");
    // Keeps the tile in sight above the sheet.
    const hidden = tile.getBoundingClientRect().bottom - (innerHeight - 290);
    if (isSheet() && hidden > 0) scrollBy({ top: hidden, behavior: calm() ? "auto" : "smooth" });
  }
  // The sheet belongs to the map, so it leaves when the map does.
  useEffect(() => {
    if (stage === "closed") return;
    const watcher = new IntersectionObserver(([entry]) => { if (!entry!.isIntersecting && isSheet()) setStage("closed"); });
    watcher.observe(top.current!);
    return () => watcher.disconnect();
  });

  /** Picks the nearest tile, so small ones are easy to hit with a thumb. */
  function tap(event: MouseEvent<HTMLElement>) {
    if (event.detail === 0) return;
    const box = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - box.left) / box.width) * frame.width;
    const y = ((event.clientY - box.top) / box.height) * frame.height;
    const gap = ({ layout: { [shape]: at } }: HomePark) => Math.hypot(Math.max(at.x - x, 0, x - at.x - at.w), Math.max(at.y - y, 0, y - at.y - at.h));
    const nearest = parks.reduce((best, entry) => (gap(entry) < gap(best) ? entry : best));
    if (gap(nearest) < 22) choose(nearest.id);
  }

  return (
    <>
      <Tone color={park.color} />
      <div className="explore over-wide">
        <div className="ways" ref={top}>
          <h1 className="title">Where shall we go?</h1>
          <Tabs label="Arrange the parks" options={SHAPES} value={shape} onChange={setShape} />
          <div className="map-scroll">
            <div className={`field as-${shape}`} role="group" aria-label="All 64 national parks" style={{ aspectRatio: `${frame.width} / ${frame.height}` }} onClick={tap}>
              <svg viewBox={`0 0 ${frame.width} ${frame.height}`} aria-hidden="true">
                <g className="land">
                  <path d={land} />
                  {insets.map((inset) => (
                    <g key={inset.id}>
                      <rect x={inset.x} y={inset.y} width={inset.box} height={inset.box} />
                      <path d={inset.path} />
                      <text x={inset.x + inset.box / 2} y={inset.y - 8}>{inset.name}</text>
                    </g>
                  ))}
                </g>
                <g className="decades">{decades.map(({ name: decade, x }) => <text key={decade} x={x} y={frame.height - 9}>{decade}</text>)}</g>
              </svg>
              {parks.map((entry, i) => {
                const { x, y, w, h } = entry.layout[shape];
                const state = [marks.been.has(entry.id) && "been", marks.want.has(entry.id) && "want", !matching.has(entry.id) && "dim", entry.id === chosen && "chosen"].filter(Boolean).join(" ");
                const words = `${shortName(entry.name)}${marks.been.has(entry.id) ? ", been there" : ""}${marks.want.has(entry.id) ? ", on the wishlist" : ""}`;
                return (
                  <button key={entry.id} type="button" data-park={entry.id} className={`tile spot ${state}`} aria-label={words} aria-pressed={entry.id === chosen} title={shortName(entry.name)}
                    style={{ "--x": x / 10, "--y": y / 10, "--w": w / 10, "--h": h / 10, transitionDelay: `${(i % 16) * 14}ms`, ...shade(entry.color) } as CSSProperties}
                    onClick={(event) => { if (event.detail === 0) choose(entry.id); /* From the keyboard. A tap is handled by the map. */ }}>
                    {entry.photo && <img src={parkPhoto(entry.photo.url, 480)} alt="" />}
                    {shape === "size" && w > 115 && h > 55 && <span className="words">{shortName(entry.name)}</span>}
                  </button>
                );
              })}
            </div>
          </div>
          <p className="soft note">{SHAPES.find((entry) => entry.id === shape)!.note}</p>
          {(marks.been.size > 0 || marks.want.size > 0) && (
            <p className="legend">
              <span className="key been" /> {person?.nickname} has been to {marks.been.size} of 64
              <span className="key want" /> {marks.want.size} on the wishlist
            </p>
          )}
        </div>

        <ChosenPark park={park} pick={pick} stage={stage} travels={leaving !== park.id} onStage={setStage} />
      </div>

      <section className="find" aria-labelledby="find-title">
        <div className="filters">
          <h2 id="find-title">Find a park</h2>
          <label><span className="visually-hidden">Name or state</span> <input type="search" placeholder="Name or state" value={name} onChange={(event) => setName(event.currentTarget.value)} /></label>
          <label><span className="visually-hidden">Camping open in</span>
            <select value={month} onChange={(event) => setMonth(event.currentTarget.value)}>
              <option value="">Camping any time</option>
              {MONTHS.map((entry, i) => <option key={entry} value={i + 1}>Camping in {entry}</option>)}
            </select>
          </label>
          <label><span className="visually-hidden">Things to do</span>
            <select value={activity} onChange={(event) => setActivity(event.currentTarget.value)}>
              <option value="">Anything to do</option>
              {activities.map((entry) => <option key={entry.id} value={entry.id}>{entry.label}</option>)}
            </select>
          </label>
          {person && (
            <label><span className="visually-hidden">{person.nickname}&rsquo;s parks</span>
              <select value={mark} onChange={(event) => setMark(event.currentTarget.value)}>
                <option value="">All of {person.nickname}&rsquo;s parks</option><option value="been">Been there</option><option value="new">Not been yet</option><option value="want">On the wishlist</option>
              </select>
            </label>
          )}
          <p role="status" className="how-many">{matching.size ? <><strong key={matching.size} className="number">{matching.size}</strong> park{matching.size === 1 ? "" : "s"}</> : "No park matches"}</p>
          {filtered && <button type="button" className="quiet" onClick={() => { setName(""); setMonth(""); setActivity(""); setMark(""); }}>Show all</button>}
          {notes && <p className="soft unsure">{notes}</p>}
        </div>
        <Wall items={parks} show={matching} id={idOf} style={shadeOf}>
          {(entry, _, sizes) => (
            <Link href={`/parks/${entry.id}`} prefetch={false} onClick={() => { setLeaving(entry.id); setPick({ id: entry.id, from: null }); }}>
              {entry.photo && (
                <ViewTransition name={leaving === entry.id ? `park-photo-${entry.id}` : undefined} share="travel" default="none">
                  <img src={parkPhoto(entry.photo.url, 800)} srcSet={parkPhotos(entry.photo.url)} sizes={sizes} alt="" loading="lazy" />
                </ViewTransition>
              )}
              {marks.been.has(entry.id) ? <span className="mark been">Been there</span> : marks.want.has(entry.id) && <span className="mark want">Wishlist</span>}
              <span className="words"><strong>{shortName(entry.name)}</strong> <span>{stateNames(entry.states)}</span></span>
            </Link>
          )}
        </Wall>
      </section>
    </>
  );
}

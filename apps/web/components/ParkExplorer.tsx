"use client";

import type { OpenStatus } from "@parks/core/vocab";
import Link from "next/link";
import { type CSSProperties, type MouseEvent, useEffect, useMemo, useRef, useState, ViewTransition } from "react";

import { area, MONTHS, parkPhoto, shortName, stateNames } from "@/lib/format";
import { useJournal } from "@/lib/journal";
import { calm } from "@/lib/grow";
import { useKept } from "@/lib/kept";
import type { Layout } from "@/lib/layouts";
import { ChosenPark, isSheet, type Pick, type Stage } from "./ChosenPark";

export type HomePark = {
  id: string; name: string; states: string[]; acres: number; established_on: string; summary: string | null; activities: string[];
  photo: { url: string; alt: string; credit: string } | null; camping: OpenStatus[] | null; layout: Layout;
};
type Shape = "map" | "size" | "age";
type Props = {
  parks: HomePark[];
  land: string;
  insets: { id: string; name: string; x: number; y: number; box: number; path: string }[];
  frame: { width: number; height: number };
  years: { year: number; x: number }[];
  activities: { id: string; label: string }[];
};

const SHAPES: { id: Shape; label: string; note: string }[] = [
  { id: "map", label: "On the map", note: "Tap a park to see it. Where parks are close together, their circles have moved aside a little." },
  { id: "size", label: "By size", note: "The bigger the circle, the bigger the park. The very smallest are drawn a little larger so you can tap them." },
  { id: "age", label: "By age", note: "From the first national park, in 1872, to the newest." },
];
const SORT: Record<Shape, (a: HomePark, b: HomePark) => number> = {
  map: (a, b) => a.name.localeCompare(b.name), size: (a, b) => b.acres - a.acres, age: (a, b) => (a.established_on < b.established_on ? -1 : 1),
};
const R = 50; // Every circle is drawn at this radius and scaled, so changing shape only moves and scales it.

export function ParkExplorer({ parks, land, insets, frame, years, activities }: Props) {
  const { person, marks } = useJournal();
  const [shape, setShape] = useKept<Shape>("shape", "map");
  const [pick, setPick] = useKept<Pick>("pick", { id: "yell", from: null });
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

  const shown = parks.filter((park) => matching.has(park.id)).sort(SORT[shape]);
  const park = parks.find((entry) => entry.id === chosen)!;
  const filtered = name || month || activity || mark;

  function choose(id: string) {
    const circle = top.current!.querySelector(`[data-park="${id}"] .back`)!;
    setPick({ id, from: circle });
    if (stage === "closed") setStage("peek");
    // Keeps the circle in sight above the sheet.
    const hidden = circle.getBoundingClientRect().bottom - (innerHeight - 290);
    if (isSheet() && hidden > 0) scrollBy({ top: hidden, behavior: calm() ? "auto" : "smooth" });
  }
  // The sheet belongs to the map, so it leaves when the map does.
  useEffect(() => {
    if (stage === "closed") return;
    const watcher = new IntersectionObserver(([entry]) => { if (!entry!.isIntersecting && isSheet()) setStage("closed"); });
    watcher.observe(top.current!);
    return () => watcher.disconnect();
  });

  /** Picks the nearest circle, so small ones are easy to hit with a thumb. */
  function tap(event: MouseEvent<SVGSVGElement>) {
    const matrix = event.currentTarget.getScreenCTM();
    if (!matrix) return;
    const { x, y } = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    const gap = (entry: HomePark) => Math.hypot(entry.layout[shape].x - x, entry.layout[shape].y - y) - entry.layout[shape].r;
    const nearest = parks.reduce((best, entry) => (gap(entry) < gap(best) ? entry : best));
    if (gap(nearest) < 22) choose(nearest.id);
  }

  return (
    <>
      <div className="explore">
        <div ref={top}>
          <div className="shapes" role="group" aria-label="Arrange the parks">
            {SHAPES.map((entry) => <button key={entry.id} type="button" aria-pressed={shape === entry.id} onClick={() => setShape(entry.id)}>{entry.label}</button>)}
          </div>
          <div className="map-scroll">
            <svg className={`parks-map as-${shape}`} viewBox={`0 0 ${frame.width} ${frame.height}`} role="group" aria-label="All 64 national parks" onClick={tap}>
              <defs><clipPath id="round" clipPathUnits="objectBoundingBox"><circle cx=".5" cy=".5" r=".5" /></clipPath></defs>
              <g className="land" aria-hidden="true">
                <path d={land} />
                {insets.map((inset) => (
                  <g key={inset.id}>
                    <rect x={inset.x} y={inset.y} width={inset.box} height={inset.box} rx="6" />
                    <path d={inset.path} />
                    <text x={inset.x + inset.box / 2} y={inset.y - 7}>{inset.name}</text>
                  </g>
                ))}
              </g>
              <g className="years" aria-hidden="true">
                {years.map(({ year, x }) => <g key={year}><line x1={x} x2={x} y1="20" y2={frame.height - 34} /><text x={x} y={frame.height - 10}>{year}</text></g>)}
              </g>
              {parks.map((entry, i) => {
                const { x, y, r } = entry.layout[shape];
                const state = [marks.been.has(entry.id) && "been", marks.want.has(entry.id) && "want", !matching.has(entry.id) && "dim", entry.id === chosen && "chosen"].filter(Boolean).join(" ");
                const words = `${shortName(entry.name)}${marks.been.has(entry.id) ? ", been there" : ""}${marks.want.has(entry.id) ? ", on the wishlist" : ""}`;
                return (
                  <g key={entry.id} data-park={entry.id} className={`spot ${state}`} role="button" tabIndex={0} aria-label={words} aria-pressed={entry.id === chosen}
                    style={{ transform: `translate(${x}px, ${y}px) scale(${r / R})`, transitionDelay: `${(i % 16) * 12}ms` } as CSSProperties}
                    onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); choose(entry.id); } }}>
                    <title>{shortName(entry.name)}</title>
                    <circle className="back" r={R} />
                    {entry.photo && <image href={parkPhoto(entry.photo.url, 220, true)} x={-R} y={-R} width={2 * R} height={2 * R} preserveAspectRatio="xMidYMid slice" clipPath="url(#round)" />}
                    <circle className="ring" r={R} />
                  </g>
                );
              })}
            </svg>
          </div>
          <p className="soft">{SHAPES.find((entry) => entry.id === shape)!.note}</p>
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
        <h2 id="find-title">Find a park</h2>
        <div className="filters">
          <label>Name or state <input type="search" value={name} onChange={(event) => setName(event.currentTarget.value)} /></label>
          <label>Camping open in
            <select value={month} onChange={(event) => setMonth(event.currentTarget.value)}>
              <option value="">Any month</option>
              {MONTHS.map((entry, i) => <option key={entry} value={i + 1}>{entry}</option>)}
            </select>
          </label>
          <label>Things to do
            <select value={activity} onChange={(event) => setActivity(event.currentTarget.value)}>
              <option value="">Anything</option>
              {activities.map((entry) => <option key={entry.id} value={entry.id}>{entry.label}</option>)}
            </select>
          </label>
          {person && (
            <label>{person.nickname}&rsquo;s parks
              <select value={mark} onChange={(event) => setMark(event.currentTarget.value)}>
                <option value="">All of them</option><option value="been">Been there</option><option value="new">Not been yet</option><option value="want">On the wishlist</option>
              </select>
            </label>
          )}
          {filtered && <button type="button" className="quiet" onClick={() => { setName(""); setMonth(""); setActivity(""); setMark(""); }}>Show all</button>}
        </div>
        <p className="soft" role="status">{shown.length ? `${shown.length} park${shown.length === 1 ? "" : "s"}.` : "No park matches. Try fewer choices."} {notes}</p>
        <ul className="park-list">
          {shown.map((entry) => (
            <li key={entry.id} className={marks.been.has(entry.id) ? "been" : marks.want.has(entry.id) ? "want" : undefined}>
              <Link href={`/parks/${entry.id}`} prefetch={false} onClick={() => { setLeaving(entry.id); setPick({ id: entry.id, from: null }); }}>
                {entry.photo ? (
                  <ViewTransition name={leaving === entry.id ? `park-photo-${entry.id}` : undefined} share="travel" default="none">
                    <img src={parkPhoto(entry.photo.url, 480)} alt="" loading="lazy" />
                  </ViewTransition>
                ) : <span className="no-photo" />}
                <strong>{shortName(entry.name)}</strong>
                <span>{shape === "size" ? area(entry.acres) : shape === "age" ? `Since ${entry.established_on.slice(0, 4)}` : stateNames(entry.states)}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

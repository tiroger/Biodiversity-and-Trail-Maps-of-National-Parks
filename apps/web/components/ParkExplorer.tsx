"use client";

import type { OpenStatus } from "@parks/core/vocab";
import Link from "next/link";
import { type CSSProperties, type MouseEvent, useEffect, useLayoutEffect, useMemo, useRef, useState, ViewTransition } from "react";
import { flushSync } from "react-dom";

import { MONTHS, parkPhoto, parkPhotos, shortName, stateNames } from "@/lib/format";
import { useJournal } from "@/lib/journal";
import { useAsking, useTold } from "@/lib/asking";
import { photoAhead } from "@/lib/ahead";
import { calm, grow } from "@/lib/grow";
import { intoSight } from "@/lib/in-sight";
import { choosePark, chosenPark, onChosenPark } from "@/lib/chosen";
import { useKept } from "@/lib/kept";
import type { Layout } from "@/lib/layouts";
import { trail, wayOf } from "@/lib/trail";
import { ChosenPark, isSheet, type Pick, type Stage } from "./ChosenPark";
import { useUnseen } from "@/lib/unseen";
import { PageTone } from "./PageTone";
import { Peek, type Peeking } from "./Peek";
import { type Start, Starts } from "./Starts";
import { Tabs } from "./Tabs";
import { shade, type SiteColor } from "./Tone";
import { Trail } from "./Trail";
import { Wall } from "./Wall";

export type HomePark = {
  id: string; name: string; states: string[]; acres: number; established_on: string; summary: string | null; activities: string[];
  photo: { url: string; alt: string; credit: string } | null; color: SiteColor | null; camping: OpenStatus[] | null; layout: Layout;
};
export type Shape = "map" | "size" | "age";
type Props = {
  parks: HomePark[];
  starts: Start[];
  /** Each state's own outline. */
  lands: { state: string | null; path: string }[];
  insets: { id: string; state: string; name: string; x: number; y: number; box: number; path: string }[];
  frame: { width: number; height: number };
  decades: { name: string; x: number }[];
  activities: { id: string; label: string }[];
};

const SHAPES: { id: Shape; label: string }[] = [
  { id: "map", label: "On the map" },
  { id: "size", label: "By size" },
  { id: "age", label: "By age" },
];
const idOf = (park: HomePark) => park.id;
const shadeOf = (park: HomePark) => shade(park.color);

/** The old words fade where they stand, so the new ones have something to follow. */
function wordsLeave(panel: HTMLElement) {
  if (calm()) return;
  for (const words of panel.querySelectorAll<HTMLElement>(":scope > .rise")) {
    const copy = words.cloneNode(true) as HTMLElement;
    copy.classList.remove("rise");
    copy.setAttribute("aria-hidden", "true");
    copy.style.cssText = `position:absolute;grid-area:auto;margin:0;left:${words.offsetLeft}px;top:${words.offsetTop}px;width:${Math.ceil(words.getBoundingClientRect().width) + 1}px`; // Rounding down would break a line.
    panel.append(copy);
    const gone = () => copy.remove();
    copy.animate({ opacity: [1, 0], transform: ["none", "translateY(-10px)"] }, { duration: isSheet() ? 120 : 200, easing: "ease-out", fill: "both" }).finished.then(gone, gone);
  }
}

/** Photos land on the map one after another, but only the first time it is shown. */
let landed = false;
/** How far the sheet was open when this page was left. */
let lastStage: Stage = "peek";

export function ParkExplorer({ parks, starts, lands, insets, frame, decades, activities }: Props) {
  const { person, marks, stops } = useJournal();
  const [shape, setShape] = useKept<Shape>("shape", "map");
  /** Chosen here before, or on another page. */
  const [wanted] = useState(chosenPark);
  const [pick, setPick] = useState<Pick | null>(wanted ? { id: wanted, from: null } : null);
  /** Nothing is chosen while this is "closed". */
  const [stage, setStage] = useState<Stage>(wanted ? lastStage : "closed");
  const [name, setName] = useKept("name", "");
  const [month, setMonth] = useKept("month", "");
  const [activity, setActivity] = useKept("activity", "");
  const [mark, setMark] = useKept("mark", "");
  /** The park whose card was just followed, so its photo travels from the card and not from the panel. */
  const [leaving, setLeaving] = useState<string | null>(null);
  /** The park to light up on the map while someone points at a way in. */
  const [lit, setLit] = useState<string | null>(null);
  const [fresh] = useState(!landed);
  /** Whether the panel was just opened, and not changed from one park to another. */
  const [opening, setOpening] = useState(false);
  /** The parks that an answer is about. */
  const told = useTold();
  const { open: askOpen, busy } = useAsking();
  const top = useRef<HTMLDivElement>(null);
  const peek = useRef<Peeking>(null);
  const list = useRef<HTMLElement>(null);
  useUnseen(list);
  const hops = useRef<ReturnType<typeof setTimeout>>(undefined);
  const chosen = stage === "closed" ? null : pick?.id;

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

  /** From park to park, in the order they were visited. */
  const way = useMemo(() => {
    const places = new Map(parks.map(({ id, layout: { map } }) => [id, [map.x + map.w / 2, map.y + map.h / 2] as const]));
    const ids = wayOf(stops).filter((id) => places.has(id));
    return ids.length > 1 ? trail(ids.map((id) => places.get(id)!)) : "";
  }, [parks, stops]);

  /** Still the last one while its panel is leaving. */
  const park = parks.find((entry) => entry.id === pick?.id);
  const filtered = name || month || activity || mark;

  const tileOf = (id: string) => top.current!.querySelector<HTMLElement>(`[data-park="${id}"]`)!;
  function choose(id: string, from: HTMLElement = tileOf(id), byKeyboard = false) {
    clearTimeout(hops.current);
    setLit(null);
    if (id === chosen) return close();
    if (chosen) wordsLeave(top.current!.querySelector<HTMLElement>(".park-sheet")!);
    flushSync(() => { setOpening(!chosen); setPick({ id, from }); if (stage === "closed") setStage("peek"); });
    if (byKeyboard) top.current!.querySelector<HTMLElement>(".park-sheet")!.focus({ preventScroll: true });
    if (!isSheet()) return;
    // Keeps the tile in sight above the sheet.
    const behavior = calm() ? "auto" : "smooth";
    const tile = tileOf(id);
    const { top: above, bottom } = tile.getBoundingClientRect();
    const hidden = above < 0 ? above - 90 : Math.max(0, bottom - (innerHeight - 290));
    if (hidden) scrollBy({ top: hidden, behavior });
    const map = tile.closest(".map-scroll")!;
    map.scrollBy({ left: tile.getBoundingClientRect().left + tile.offsetWidth / 2 - innerWidth / 2, behavior });
  }
  /** Back to the whole map. Beside the map, the photo returns to its place on it. */
  function close() {
    if (!chosen) return;
    const panel = top.current!.querySelector(".park-sheet")!;
    const photo = panel.querySelector("img");
    const from = photo?.getBoundingClientRect();
    const focused = panel.contains(document.activeElement);
    const tile = tileOf(chosen);
    flushSync(() => setStage("closed"));
    if (focused) tile.focus({ preventScroll: true });
    if (photo && from && !isSheet()) grow(from, tile.getBoundingClientRect(), [photo.currentSrc], tile.querySelector("img") ?? tile, { host: top.current!, veil: panel.querySelector(".panel-shade"), faint: true });
  }
  /** Hops around the map, slower and slower, and stays where it stops. */
  function surprise(byKeyboard: boolean) {
    clearTimeout(hops.current);
    const some = parks.filter((entry) => matching.has(entry.id));
    const from = some.length ? some : parks;
    const any = () => from[Math.floor(Math.random() * from.length)]!.id;
    const hop = (left: number) => {
      const id = any();
      if (!left) return choose(id, undefined, byKeyboard);
      setLit(id);
      hops.current = setTimeout(() => hop(left - 1), 70 + (9 - left) ** 2 * 4);
    };
    hop(calm() ? 0 : 9);
  }
  // An answer lights up the map, so the map has to be in sight. On a phone the sheet covers what is below it.
  const answered = told !== null;
  useEffect(() => {
    if (!answered) return;
    const map = top.current!.querySelector<HTMLElement>(".map-scroll")!;
    if (!isSheet()) return intoSight(map);
    const spread = map.querySelector<HTMLElement>(".spread")!;
    const fit = Math.min(1, (map.clientWidth - 2 * parseFloat(getComputedStyle(map).paddingLeft)) / spread.offsetWidth);
    spread.style.setProperty("--fit", String(fit));
    map.scrollTo({ left: 0, behavior: calm() ? "auto" : "smooth" });
    intoSight(map, spread.offsetHeight * fit);
  }, [answered]);
  // The menu can let go of the park too.
  useEffect(() => onChosenPark(() => { if (!chosenPark()) close(); }));
  useEffect(() => { choosePark(chosen ?? null); lastStage = stage === "full" ? "full" : "peek"; }, [chosen, stage]);
  useEffect(() => { landed = true; }, []);
  useEffect(() => () => clearTimeout(hops.current), []);
  // On a phone the map is wider than the screen. Coming back to it, the chosen park is in sight again.
  useLayoutEffect(() => {
    const tile = top.current!.querySelector<HTMLElement>('.tile[aria-pressed="true"]');
    if (tile && isSheet()) tile.closest(".map-scroll")!.scrollLeft += tile.getBoundingClientRect().left + tile.offsetWidth / 2 - innerWidth / 2;
  }, []);
  // The sheet belongs to the map, so it leaves when the map does.
  useEffect(() => {
    if (stage === "closed") return;
    const watcher = new IntersectionObserver(([entry]) => { /* It also reports the map gone when the whole page is left. Then the park stays chosen for the way back. */ if (!entry!.isIntersecting && entry!.target.isConnected && isSheet()) setStage("closed"); });
    watcher.observe(top.current!);
    return () => watcher.disconnect();
  });

  /** The photo for the panel is on its way before the click. */
  const soon = ({ photo }: HomePark) => { if (photo) photoAhead(photo.url, "panel"); };
  const point = (id: string | null) => { setLit(id); const entry = parks.find((some) => some.id === id); if (entry) soon(entry); };

  /** Picks the card under the pointer, or the nearest tile. */
  function tap(event: MouseEvent<HTMLElement>) {
    if (event.detail === 0) return;
    const box = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - box.left) / box.width) * frame.width;
    const y = ((event.clientY - box.top) / box.height) * frame.height;
    const id = peek.current!.at(x, y);
    if (!id) return close();
    choose(id, peek.current!.card(id) ?? undefined);
    peek.current!.clear();
  }

  /** Opening a park on the map changes nothing down here, so these photos are not gone through again. */
  const wall = useMemo(() => (
    <Wall items={parks} show={matching} id={idOf} style={shadeOf}>
      {(entry, _, sizes) => (
        <Link href={`/parks/${entry.id}`} prefetch={false} onClick={() => setLeaving(entry.id)}>
          {entry.photo && (
            <ViewTransition name={leaving === entry.id ? `park-photo-${entry.id}` : undefined} share="travel of-park" default="none">
              <img src={parkPhoto(entry.photo.url, 800)} srcSet={parkPhotos(entry.photo.url)} sizes={sizes} alt="" loading="lazy" className="arrives" />
            </ViewTransition>
          )}
          {marks.been.has(entry.id) ? <span className="mark been">Been there</span> : marks.want.has(entry.id) && <span className="mark want">Wishlist</span>}
          <span className="words"><strong>{shortName(entry.name)}</strong> <span>{stateNames(entry.states)}</span></span>
        </Link>
      )}
    </Wall>
  ), [parks, matching, leaving, marks.been, marks.want]);

  return (
    <>
      <PageTone color={chosen && park ? park.color : null} />
      <div className={`explore over-wide ${chosen ? "with-park" : ""}`} ref={top} onKeyDown={(event) => { if (event.key === "Escape") close(); }}>
        <div className="ways">
          <h1 className="title">Where shall we go?</h1>
          <Tabs label="Arrange the parks" options={SHAPES} value={shape} onChange={setShape} />
          <div className="map-scroll">
            <div className={`spread as-${shape} ${lit ? "lighting" : ""} ${told ? "answering" : ""} ${askOpen && busy ? "wondering" : ""} ${fresh ? "landing" : ""}`} role="group" aria-label="All 64 national parks" style={{ aspectRatio: `${frame.width} / ${frame.height}` }} onClick={tap}>
              <svg viewBox={`0 0 ${frame.width} ${frame.height}`} aria-hidden="true">
                <g className="land">
                  {lands.map(({ state, path }, i) => <path key={state ?? i} data-state={state ?? undefined} d={path} />)}
                  {insets.map((inset) => (
                    <g key={inset.id}>
                      <rect x={inset.x} y={inset.y} width={inset.box} height={inset.box} />
                      <path data-state={inset.state} d={inset.path} />
                      <text x={inset.x + inset.box / 2} y={inset.y - 8}>{inset.name}</text>
                    </g>
                  ))}
                </g>
                <g className="decades">{decades.map(({ name: decade, x }) => <text key={decade} x={x} y={frame.height - 9}>{decade}</text>)}</g>
              </svg>
              {way && <svg className="way" viewBox={`0 0 ${frame.width} ${frame.height}`} aria-hidden="true"><Trail key={way} path={way} /></svg>}
              <Peek ref={peek} parks={parks} shape={shape} been={marks.been} want={marks.want} chosen={chosen ?? null} onRest={(id) => { const entry = parks.find((some) => some.id === id); if (entry) soon(entry); }} />
              {parks.map((entry, i) => {
                const { x, y, w, h } = entry.layout[shape];
                const state = [marks.been.has(entry.id) && "been", marks.want.has(entry.id) && "want", !matching.has(entry.id) && "dim", entry.id === chosen && "chosen", entry.id === lit && "lit", told?.has(entry.id) && "told"].filter(Boolean).join(" ");
                const words = `${shortName(entry.name)}${marks.been.has(entry.id) ? ", been there" : ""}${marks.want.has(entry.id) ? ", on the wishlist" : ""}`;
                return (
                  <button key={entry.id} type="button" data-park={entry.id} className={`tile spot ${state}`} aria-label={words} aria-pressed={entry.id === chosen}
                    style={{ "--x": x / 10, "--y": y / 10, "--w": w / 10, "--h": h / 10, "--land": `${Math.round(entry.layout.map.x * .3 + (i % 7) * 20)}ms`, "--wait": `${(i % 16) * 14}ms`, ...shade(entry.color) } as CSSProperties}
                    onPointerDown={() => soon(entry)}
                    onClick={(event) => { if (event.detail === 0) { choose(entry.id, peek.current!.card(entry.id) ?? undefined, true); peek.current!.clear(); } /* From the keyboard. A tap is handled by the map. */ }}>
                    {entry.photo && <img className="arrives" src={parkPhoto(entry.photo.url, shape === "size" && w > 115 ? 480 : 240)} alt="" />}
                    {entry.layout.size.w > 115 && entry.layout.size.h > 55 && <span className="words">{shortName(entry.name)}</span>}
                  </button>
                );
              })}
            </div>
          </div>
          {(marks.been.size > 0 || marks.want.size > 0) && (
            <p className="legend">
              <span className="key been" /> {person ? `${person.nickname} has` : "You have"} been to {marks.been.size} of 64
              <span className="key want" /> {marks.want.size} on the wishlist
            </p>
          )}
        </div>

        <div className="side">
          <Starts starts={starts} parks={parks} pointed={lit} onPoint={point} onChoose={choose} onSurprise={surprise} />
          <div aria-live="polite">{park && pick && <ChosenPark park={park} pick={pick} stage={stage} opening={opening} travels={leaving !== park.id} onStage={setStage} onClose={close} />}</div>
        </div>
      </div>

      <section ref={list} className="find" aria-labelledby="find-title">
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
          {(person || marks.been.size > 0) && (
            <label><span className="visually-hidden">{person ? `${person.nickname}’s` : "Your"} parks</span>
              <select value={mark} onChange={(event) => setMark(event.currentTarget.value)}>
                <option value="">{person ? `All of ${person.nickname}’s` : "All"} parks</option><option value="been">Been there</option><option value="new">Not been yet</option><option value="want">On the wishlist</option>
              </select>
            </label>
          )}
          <p role="status" className="how-many">{matching.size ? <><strong key={matching.size} className="number">{matching.size}</strong> park{matching.size === 1 ? "" : "s"}</> : "No park matches"}</p>
          {filtered && <button type="button" className="quiet" onClick={() => { setName(""); setMonth(""); setActivity(""); setMark(""); }}>Show all</button>}
          {notes && <p className="soft unsure">{notes}</p>}
        </div>
        {wall}
      </section>
    </>
  );
}

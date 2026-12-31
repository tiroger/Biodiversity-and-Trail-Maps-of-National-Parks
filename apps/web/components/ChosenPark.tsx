"use client";

import Link from "next/link";
import { type CSSProperties, type PointerEvent, useLayoutEffect, useRef, useState, ViewTransition } from "react";

import { area, photoCredit, parkPhoto, parkPhotos, shortName, stateNames } from "@/lib/format";
import { grow } from "@/lib/grow";
import type { HomePark } from "./ParkExplorer";
import { ParkMarks } from "./ParkMarks";

export type Stage = "closed" | "peek" | "full";
export type Pick = { id: string; /** The tile that was tapped, if one was. */ from: Element | null };
/** Matches the stylesheet: narrower than this, the panel slides up over the map. */
export const isSheet = () => matchMedia("(max-width: 64rem)").matches;

type Props = { park: HomePark; pick: Pick; stage: Stage; opening: boolean; travels: boolean; onStage: (stage: Stage) => void; onClose: () => void };

/** The chosen park. Beside the map on wide screens; on phones, a sheet that can be dragged. */
export function ChosenPark({ park, pick, stage, opening, travels, onStage, onClose }: Props) {
  const sheet = useRef<HTMLElement>(null);
  const photo = useRef<HTMLImageElement>(null);
  const button = useRef<HTMLAnchorElement>(null);
  const last = useRef<HTMLDivElement>(null);
  const shown = useRef<HTMLImageElement>(null);
  const flown = useRef<Pick>(null);
  const drag = useRef<{ y: number; base: number; lastY: number; speed: number; time: number; moving: boolean } | null>(null);
  const dragged = useRef(false);
  const [first] = useState(pick);
  /** It was open when this page came back, so nothing in it needs to arrive again. */
  const settled = pick === first && !opening;

  /** How far down the sheet sits at each stage, in pixels. */
  function down(at: Stage): number {
    const { offsetHeight } = sheet.current!;
    if (at === "full") return 0;
    return at === "closed" ? offsetHeight + 24 : Math.max(0, offsetHeight - button.current!.offsetTop - button.current!.offsetHeight - 20);
  }
  const put = (pixels: number) => sheet.current!.style.setProperty("--down", `${pixels}px`);
  function still(change: () => void) {
    const { style } = sheet.current!;
    style.transition = "none";
    change();
    void sheet.current!.offsetHeight;
    style.transition = "";
  }

  useLayoutEffect(() => {
    let place: DOMRect | undefined;
    const flies = pick !== flown.current && pick.from !== null;
    const { style } = sheet.current!;
    if (flies || !style.getPropertyValue("--down")) {
      // When it opens for the first time, it slides up from below the screen.
      const before = style.getPropertyValue("--down") || `${down(opening ? "closed" : stage)}px`;
      // Measures where the photo will end up, then lets the sheet slide there.
      still(() => { put(down(stage)); place = photo.current?.getBoundingClientRect(); style.setProperty("--down", before); });
    }
    put(down(stage));
    if (pick !== flown.current && !opening && shown.current && shown.current !== photo.current) last.current!.replaceChildren(shown.current); // The last photo stays under the new one until it is covered.
    else if (opening && pick !== flown.current) last.current!.replaceChildren();
    if (stage !== "closed") shown.current = photo.current;
    if (flies && pick.from && photo.current && place) {
      const small = pick.from.querySelector("img")?.currentSrc;
      grow(pick.from.getBoundingClientRect(), place, [photo.current.src, ...(small ? [small] : [])], photo.current, isSheet() ? {} : { host: sheet.current!.closest<HTMLElement>(".explore")!, veil: sheet.current!.querySelector(".panel-shade") });
    }
    flown.current = pick;
  }, [stage, pick, opening]);

  // The sheet changes height when a visit is added or the phone is turned.
  useLayoutEffect(() => {
    let height = sheet.current!.offsetHeight;
    const watcher = new ResizeObserver(() => {
      const now = sheet.current!.offsetHeight;
      // It also reports once when it starts. Moving the sheet then would cut short the slide it has just begun.
      if (now === height) return;
      height = now;
      if (!drag.current?.moving) still(() => put(down(stage)));
    });
    watcher.observe(sheet.current!);
    return () => watcher.disconnect();
  }, [stage]);

  function start(event: PointerEvent<HTMLElement>) {
    dragged.current = false;
    const on = event.target as Element;
    if (!isSheet() || on.closest("input, .marks, .close") || (stage === "full" && !on.closest(".grab, figure, h2"))) return;
    drag.current = { y: event.clientY, base: down(stage), lastY: event.clientY, speed: 0, time: event.timeStamp, moving: false };
  }
  function move(event: PointerEvent<HTMLElement>) {
    const now = drag.current;
    if (!now) return;
    if (!now.moving) {
      if (Math.abs(event.clientY - now.y) < 7) return;
      now.moving = dragged.current = true;
      sheet.current!.setPointerCapture(event.pointerId);
      sheet.current!.style.transition = "none";
    }
    now.speed = (event.clientY - now.lastY) / Math.max(1, event.timeStamp - now.time);
    now.lastY = event.clientY;
    now.time = event.timeStamp;
    put(Math.max(0, now.base + event.clientY - now.y));
  }
  function end(event: PointerEvent<HTMLElement>) {
    const now = drag.current;
    drag.current = null;
    if (!now?.moving) return;
    sheet.current!.style.transition = "";
    // A quick flick counts for more than where the finger stopped.
    const speed = event.timeStamp - now.time > 80 ? 0 : now.speed;
    const landing = now.base + event.clientY - now.y + speed * 180;
    const nearest = (["full", "peek", "closed"] as const).reduce((best, at) => (Math.abs(down(at) - landing) < Math.abs(down(best) - landing) ? at : best));
    put(down(nearest));
    onStage(nearest);
  }

  const name = shortName(park.name);
  return (
    <section ref={sheet} className={`park-sheet ${stage} ${opening ? "opening" : ""} ${settled ? "settled" : ""}`} aria-label="Chosen park" tabIndex={-1}
      onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end}
      onClickCapture={(event) => { if (dragged.current) { event.preventDefault(); event.stopPropagation(); dragged.current = false; } }}
      onDragStart={(event) => { if (isSheet()) event.preventDefault(); }}>
      <button type="button" className="grab" aria-expanded={stage === "full"} aria-label={stage === "full" ? "Show less" : "Show more"} onClick={() => onStage(stage === "full" ? "peek" : "full")} />
      <button type="button" className="close" aria-label="Close" onClick={onClose}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7L17 17M17 7L7 17" /></svg>
      </button>
      <div ref={last} className="last" aria-hidden="true" />
      {park.photo && (
        <figure>
          <ViewTransition name={travels ? `park-photo-${park.id}` : undefined} share="travel" default="none">
            <img key={park.id} ref={photo} src={parkPhoto(park.photo.url, 800)} srcSet={parkPhotos(park.photo.url)} sizes="(max-width: 64rem) 8rem, 60vw" alt={park.photo.alt} />
          </ViewTransition>
          <ViewTransition name={travels ? `park-shade-${park.id}` : undefined} share="travel-shade" default="none"><div className="panel-shade" /></ViewTransition>
          <figcaption className="credit">{photoCredit(park.photo.credit)}</figcaption>
        </figure>
      )}
      <ViewTransition key={`name-${park.id}`} name={travels ? `park-name-${park.id}` : undefined} share="travel-words" default="none"><h2 className="rise">{name}</h2></ViewTransition>
      <p key={`facts-${park.id}`} className="soft rise" style={{ "--i": 1 } as CSSProperties}>{stateNames(park.states)}. {area(park.acres)}. A national park since {park.established_on.slice(0, 4)}.</p>
      {park.summary && <p key={`summary-${park.id}`} className="summary rise" style={{ "--i": 2 } as CSSProperties}>{park.summary}</p>}
      <Link ref={button} className="button" href={`/parks/${park.id}`}><span key={park.id} className="fresh">Explore {name}</span></Link>
      <ParkMarks key={`marks-${park.id}`} parkId={park.id} />
    </section>
  );
}

"use client";

import Link from "next/link";
import { type CSSProperties, type PointerEvent, useLayoutEffect, useRef, ViewTransition } from "react";

import { area, photoCredit, parkPhoto, parkPhotos, shortName, stateNames } from "@/lib/format";
import { grow } from "@/lib/grow";
import type { HomePark } from "./ParkExplorer";
import { ParkMarks } from "./ParkMarks";

export type Stage = "closed" | "peek" | "full";
export type Pick = { id: string; /** The tile that was tapped, if one was. */ from: Element | null };
/** Matches the stylesheet: narrower than this, the panel slides up over the map. */
export const isSheet = () => matchMedia("(max-width: 64rem)").matches;

type Props = { park: HomePark; pick: Pick; stage: Stage; travels: boolean; onStage: (stage: Stage) => void };

/** The chosen park. Beside the map on wide screens; on phones, a sheet that can be dragged. */
export function ChosenPark({ park, pick, stage, travels, onStage }: Props) {
  const sheet = useRef<HTMLElement>(null);
  const photo = useRef<HTMLImageElement>(null);
  const button = useRef<HTMLAnchorElement>(null);
  const flown = useRef(pick);
  const drag = useRef<{ y: number; base: number; lastY: number; speed: number; time: number; moving: boolean } | null>(null);
  const dragged = useRef(false);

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
    const before = sheet.current!.style.getPropertyValue("--down");
    let place: DOMRect | undefined;
    // Measures where the photo will end up, then lets the sheet slide there.
    still(() => { put(down(stage)); place = photo.current?.getBoundingClientRect(); if (before) sheet.current!.style.setProperty("--down", before); });
    put(down(stage));
    if (pick !== flown.current && pick.from && photo.current && place) {
      const small = pick.from.querySelector("img")?.src;
      grow(pick.from.getBoundingClientRect(), place, [photo.current.src, ...(small ? [small] : [])], photo.current);
    }
    flown.current = pick;
  }, [stage, pick]);

  // The sheet changes height when a visit is added or the phone is turned.
  useLayoutEffect(() => {
    const watcher = new ResizeObserver(() => { if (!drag.current?.moving) still(() => put(down(stage))); });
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
    <section ref={sheet} className={`park-sheet ${stage}`} aria-live="polite" aria-label="Chosen park"
      onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end}
      onClickCapture={(event) => { if (dragged.current) { event.preventDefault(); event.stopPropagation(); dragged.current = false; } }}
      onDragStart={(event) => { if (isSheet()) event.preventDefault(); }}
      onKeyDown={(event) => { if (event.key === "Escape" && isSheet()) onStage("closed"); }}>
      <button type="button" className="grab" aria-expanded={stage === "full"} aria-label={stage === "full" ? "Show less" : "Show more"} onClick={() => onStage(stage === "full" ? "peek" : "full")} />
      <button type="button" className="close" aria-label="Close" onClick={() => onStage("closed")}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7L17 17M17 7L7 17" /></svg>
      </button>
      {park.photo && (
        <figure>
          <ViewTransition name={travels ? `park-photo-${park.id}` : undefined} share="travel" default="none">
            <img key={park.id} ref={photo} src={parkPhoto(park.photo.url, 800)} srcSet={parkPhotos(park.photo.url)} sizes="(max-width: 64rem) 8rem, 60vw" alt={park.photo.alt} />
          </ViewTransition>
          <figcaption className="credit">{photoCredit(park.photo.credit)}</figcaption>
        </figure>
      )}
      <h2 key={`name-${park.id}`} className="rise">{name}</h2>
      <p key={`facts-${park.id}`} className="soft rise" style={{ "--i": 1 } as CSSProperties}>{stateNames(park.states)}. {area(park.acres)}. A national park since {park.established_on.slice(0, 4)}.</p>
      <p key={`summary-${park.id}`} className="summary rise" style={{ "--i": 2 } as CSSProperties}>{park.summary}</p>
      <Link ref={button} className="button" href={`/parks/${park.id}`}>Explore {name}</Link>
      <ParkMarks key={`marks-${park.id}`} parkId={park.id} />
    </section>
  );
}

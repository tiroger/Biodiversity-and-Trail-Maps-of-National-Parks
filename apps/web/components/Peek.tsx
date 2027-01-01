"use client";

import { type CSSProperties, type Ref, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from "react";

import { parkPhoto, shortName, stateNames } from "@/lib/format";
import { calm } from "@/lib/grow";
import { cardBy, part } from "@/lib/part";
import { FRAME, type Spot } from "@/lib/settle";
import type { HomePark, Shape } from "./ParkExplorer";
import { shade } from "./Tone";

/** A pointer that only passes over a park does not open it. */
const DWELL = 45;
/** How near to a tile counts as on it, so small ones are easy to hit. */
const NEAR = 22;
/** So many cards can still be closing while the next one opens. */
const KEPT = 5;

export type Peeking = {
  /** The park at this place on the map: the one whose card lies there, or else the nearest tile. */
  at: (x: number, y: number) => string | null;
  /** The card that is open over this park. */
  card: (id: string) => HTMLElement | null;
  /** Without a card closing, because its photo flies on from here. */
  clear: () => void;
};
type Props = { ref: Ref<Peeking>; parks: HomePark[]; shape: Shape; been: ReadonlySet<string>; want: ReadonlySet<string>; /** It is open beside the map already. */ chosen: string | null; onRest: (id: string) => void };

const gap = (at: Spot, x: number, y: number) => Math.hypot(Math.max(at.x - x, 0, x - at.x - at.w), Math.max(at.y - y, 0, y - at.y - at.h));
const units = (value: number) => `${value / 10}cqw`;

const cardOf = ({ layout }: HomePark, shape: Shape) => cardBy(layout[shape], shape === "map" ? layout.state : null);

/** Pointed at, a park opens into a card with its photo and name. The parks around it make room, and its state lights up. */
export function Peek({ ref, parks, shape, been, want, chosen, onRest }: Props) {
  const [near, setNear] = useState<string | null>(null);
  /** With the ones that are still closing. The last one lies on top. */
  const [cards, setCards] = useState<string[]>([]);
  const layer = useRef<HTMLDivElement>(null);
  const wait = useRef<ReturnType<typeof setTimeout>>(undefined);
  const open = near === chosen ? null : near;

  const place = parks.findIndex((park) => park.id === open);
  const own = place < 0 ? null : cardOf(parks[place]!, shape);
  // By size they fill the whole frame, so there is no room to make.
  const moves = own && shape !== "size" ? part(parks.map((park) => park.layout[shape]), place, own) : null;

  function at(x: number, y: number) {
    const spot = (park: HomePark) => park.layout[shape];
    const nearest = parks.reduce((best, park) => (gap(spot(park), x, y) < gap(spot(best), x, y) ? park : best));
    const away = gap(spot(nearest), x, y);
    if (own && away > 0 && Math.abs(x - own.x) < own.w / 2 && Math.abs(y - own.y) < own.h / 2) return open;
    return away < NEAR ? nearest.id : null;
  }
  function point(id: string | null, after = DWELL) {
    clearTimeout(wait.current);
    if (id === near) return;
    wait.current = setTimeout(() => { setNear(id); if (id) setCards((last) => [...last.filter((entry) => entry !== id), id].slice(-KEPT)); }, after);
  }
  useImperativeHandle(ref, () => ({ at, card: (id) => (id === open ? layer.current!.querySelector<HTMLElement>(".postcard.on") : null), clear: () => { clearTimeout(wait.current); setNear(null); setCards([]); } }));

  // The map's own listeners stay, and always find the latest of these.
  const act = useRef({ at, point });
  useEffect(() => { act.current = { at, point }; });
  useEffect(() => {
    const frame = layer.current!.parentElement!;
    const move = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      const box = frame.getBoundingClientRect();
      const [x, y] = [((event.clientX - box.left) / box.width) * FRAME.width, ((event.clientY - box.top) / box.height) * FRAME.height];
      act.current.point(act.current.at(x, y));
      // The card leans towards the pointer.
      const card = layer.current?.querySelector<HTMLElement>(".postcard.on");
      if (!card || calm()) return;
      const lies = card.getBoundingClientRect();
      const lean = (value: number) => Math.max(-1, Math.min(1, value)).toFixed(3);
      card.style.setProperty("--lean-x", lean((event.clientX - lies.left - lies.width / 2) / (lies.width / 2)));
      card.style.setProperty("--lean-y", lean((event.clientY - lies.top - lies.height / 2) / (lies.height / 2)));
    };
    const leave = () => act.current.point(null, 80);
    const focus = ({ target }: FocusEvent) => { if ((target as Element).matches(".spot:focus-visible")) act.current.point((target as HTMLElement).dataset.park!, 0); };
    frame.addEventListener("pointermove", move);
    frame.addEventListener("pointerleave", leave);
    frame.addEventListener("focusin", focus);
    frame.addEventListener("focusout", leave);
    return () => { clearTimeout(wait.current); frame.removeEventListener("pointermove", move); frame.removeEventListener("pointerleave", leave); frame.removeEventListener("focusin", focus); frame.removeEventListener("focusout", leave); };
  }, []);

  useLayoutEffect(() => {
    const frame = layer.current!.parentElement!;
    const still = calm();
    parks.forEach((park, i) => {
      const { style, classList } = frame.querySelector<HTMLElement>(`.spot[data-park="${park.id}"]`)!;
      const move = still ? undefined : moves?.[i];
      style.transform = move && (move.x || move.y) ? `translate(${units(move.x)}, ${units(move.y)}) scale(${move.scale})` : "";
      classList.toggle("near", park.id === open);
    });
    const states = parks[place]?.states ?? [];
    for (const state of frame.querySelectorAll<SVGElement>("[data-state]")) state.classList.toggle("home", states.includes(state.dataset.state!));
    frame.classList.toggle("peeking", open !== null);
    const color = parks[place]?.color;
    if (color) frame.style.setProperty("--near", `oklch(.5 ${color.tone} ${color.hue})`);
  });
  // Its large photo is only worth fetching for someone who stays a moment.
  const rest = useRef(onRest);
  useEffect(() => { rest.current = onRest; });
  useEffect(() => { if (!open) return; const later = setTimeout(() => rest.current(open), 180); return () => clearTimeout(later); }, [open]);

  return (
    <div ref={layer} className="peeks" aria-hidden="true">
      {cards.map((id, z) => {
        const i = parks.findIndex((park) => park.id === id);
        const park = parks[i]!;
        const tile = park.layout[shape];
        const card = cardOf(park, shape);
        const move = id === open ? undefined : moves?.[i];
        // Closed, it is exactly the tile: as small, cropped the same, and wherever the tile has moved to.
        const fit = Math.max(tile.w / card.w, tile.h / card.h);
        const style = {
          left: units(card.x), top: units(card.y), width: units(card.w), height: units(card.h), zIndex: z,
          "--from-x": units(tile.x + tile.w / 2 - card.x + (move?.x ?? 0)), "--from-y": units(tile.y + tile.h / 2 - card.y + (move?.y ?? 0)), "--from": fit * (move?.scale ?? 1),
          "--crop-x": `${50 - (tile.w / fit / card.w) * 50}%`, "--crop-y": `${50 - (tile.h / fit / card.h) * 50}%`, ...shade(park.color),
        } as CSSProperties;
        return (
          <div key={id} className={`postcard ${id === open ? "on" : ""} ${been.has(id) ? "been" : want.has(id) ? "want" : ""}`} style={style}>
            <div className="leans">
              {park.photo && <>
                <img src={parkPhoto(park.photo.url, 240)} alt="" />
                <img className="covering" src={parkPhoto(park.photo.url, 480)} alt="" ref={(photo) => { if (photo?.complete && photo.naturalWidth) photo.classList.add("in"); }} onLoad={(event) => event.currentTarget.classList.add("in")} />
              </>}
              <span className="postcard-words"><strong>{shortName(park.name)}</strong>{stateNames(park.states) !== shortName(park.name) && <span>{stateNames(park.states)}</span>}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

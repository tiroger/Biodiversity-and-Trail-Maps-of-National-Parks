"use client";

import type { CSSProperties } from "react";

import { parkPhoto, parkPhotos } from "@/lib/format";
import type { HomePark } from "./ParkExplorer";
import { shade } from "./Tone";

export type Start = { id: string; label: string };
type Props = { starts: Start[]; parks: HomePark[]; pointed: string | null; onPoint: (id: string | null) => void; onChoose: (id: string, from: HTMLElement, byKeyboard: boolean) => void; onSurprise: (byKeyboard: boolean) => void };

const WIDER = 2.1;
/** Where each band starts and how much of it shows, in hundredths of the height. Each lies over the end of the one before, so nothing has to be laid out again as they move. */
function places(count: number, pointed: number) {
  const shares: number[] = Array.from({ length: count }, (_, i) => (i === pointed ? WIDER : i ? 1 : 1.25));
  const all = shares.reduce((sum, share) => sum + share, 0);
  let top = 0;
  return shares.map((share) => { const at = { "--top": (top / all) * 100, "--seen": (share / all) * 100 } as CSSProperties; top += share; return at; });
}

/** Ways in, before a park is chosen. None says which park it is, so there is something to guess. */
export function Starts({ starts, parks, pointed, onPoint, onChoose, onSurprise }: Props) {
  const at = places(starts.length + 1, starts.findIndex(({ id }) => id === pointed));
  return (
    <ul className="starts" aria-label="Places to start" onPointerLeave={() => onPoint(null)}>
      {starts.map(({ id, label }, i) => {
        const park = parks.find((entry) => entry.id === id)!;
        return (
          <li key={label} className={id === pointed ? "pointed" : undefined} style={at[i]}>
            <button type="button" className="start" style={shade(park.color)} /* Only when the pointer moves. A panel that closes can leave it lying here. */
              onPointerMove={(event) => { if (event.pointerType === "mouse" && id !== pointed) onPoint(id); }}
              onFocus={(event) => { if (event.currentTarget.matches(":focus-visible")) onPoint(id); }} onBlur={() => onPoint(null)} onClick={(event) => onChoose(id, event.currentTarget, event.detail === 0)}>
              {park.photo && <img src={parkPhoto(park.photo.url, 800)} srcSet={parkPhotos(park.photo.url)} sizes="(max-width: 64rem) 50vw, 40vw" alt="" className="arrives" fetchPriority="high" />}
              <span>{label}<span className="visually-hidden"> park</span></span>
            </button>
          </li>
        );
      })}
      <li className="any" style={at.at(-1)}><button type="button" className="start" onPointerMove={() => { if (pointed) onPoint(null); }} onClick={(event) => onSurprise(event.detail === 0)}><span>Surprise me</span></button></li>
    </ul>
  );
}

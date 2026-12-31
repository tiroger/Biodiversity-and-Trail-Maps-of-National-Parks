"use client";

import { parkPhoto, parkPhotos } from "@/lib/format";
import type { HomePark } from "./ParkExplorer";
import { shade } from "./Tone";

export type Start = { id: string; label: string };
type Props = { starts: Start[]; parks: HomePark[]; pointed: string | null; onPoint: (id: string | null) => void; onChoose: (id: string, from: HTMLElement, byKeyboard: boolean) => void; onSurprise: (byKeyboard: boolean) => void };

/** Ways in, before a park is chosen. None says which park it is, so there is something to guess. */
export function Starts({ starts, parks, pointed, onPoint, onChoose, onSurprise }: Props) {
  return (
    <ul className="starts" aria-label="Places to start" onPointerLeave={() => onPoint(null)}>
      {starts.map(({ id, label }) => {
        const park = parks.find((entry) => entry.id === id)!;
        return (
          <li key={label} className={id === pointed ? "pointed" : undefined}>
            <button type="button" className="start" style={shade(park.color)} /* Only when the pointer moves. A panel that closes can leave it lying here. */
              onPointerMove={(event) => { if (event.pointerType === "mouse" && id !== pointed) onPoint(id); }}
              onFocus={(event) => { if (event.currentTarget.matches(":focus-visible")) onPoint(id); }} onBlur={() => onPoint(null)} onClick={(event) => onChoose(id, event.currentTarget, event.detail === 0)}>
              {park.photo && <img src={parkPhoto(park.photo.url, 800)} srcSet={parkPhotos(park.photo.url)} sizes="(max-width: 64rem) 50vw, 40vw" alt="" />}
              <span>{label}<span className="visually-hidden"> park</span></span>
            </button>
          </li>
        );
      })}
      <li className="any"><button type="button" className="start" onPointerMove={() => { if (pointed) onPoint(null); }} onClick={(event) => onSurprise(event.detail === 0)}><span>Surprise me</span></button></li>
    </ul>
  );
}

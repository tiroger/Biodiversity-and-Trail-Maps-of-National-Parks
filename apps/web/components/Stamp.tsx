import { type CSSProperties, useId } from "react";

import { stampDay } from "@/lib/format";
import type { SiteColor } from "./Tone";

/** What a park's stamps have in common. The shape is the park's outline, drawn to fit the middle of a stamp. */
export type StampPark = { id: string; name: string; /** "National Park", on the stamp its photos earn. */ kind: string; shape: string | null; color: SiteColor | null };

const MIDDLE = 100;
const arc = (r: number, from: number, to: number) => {
  const at = (turn: number) => { const a = (turn - 90) * (Math.PI / 180); return `${(MIDDLE + Math.cos(a) * r).toFixed(1)} ${(MIDDLE + Math.sin(a) * r).toFixed(1)}`; };
  return `M${at(from)}A${r} ${r} 0 ${Math.abs(to - from) > 180 ? 1 : 0} ${to > from ? 1 : 0} ${at(to)}`;
};
/** Letters are about half as wide as they are tall. */
const fit = (text: string, r: number, turn: number, most: number) => Math.min(most, (r * turn * (Math.PI / 180)) / (text.length * 0.5)).toFixed(1);

/** A long name goes around twice. */
function lines(name: string): string[] {
  if (name.length <= 36) return [name];
  const spaces = [...name.matchAll(/ /g)].map(({ index }) => index);
  const cut = spaces.reduce((best, at) => (Math.abs(at - name.length * 0.54) < Math.abs(best - name.length * 0.54) ? at : best));
  return [name.slice(0, cut), name.slice(cut + 1)];
}

/** The same place always gives the same number, from 0 to 1. */
export function chance(text: string, salt = 0): number {
  let n = 2166136261 ^ salt;
  for (let i = 0; i < text.length; i++) n = Math.imul(n ^ text.charCodeAt(i), 16777619);
  n = Math.imul(n ^ (n >>> 15), 2246822507);
  return ((n ^ (n >>> 13)) >>> 0) / 2 ** 32;
}

/** Each stamp has its own ink, leans its own way, and is a little worn somewhere else. */
export const inked = (place: string, { color }: StampPark) =>
  ({ "--ink-hue": color?.hue ?? 262, "--lean": `${(chance(place) * 26 - 13).toFixed(1)}deg`, "--worn": `${Math.round(chance(place, 1) * 100)}% ${Math.round(chance(place, 2) * 100)}%` }) as CSSProperties;

/** Rubber stamps come with different edges. */
function Edge({ kind }: { kind: number }) {
  if (kind === 0) return <><circle r="96" cx="100" cy="100" strokeWidth="4" /><circle r="90.5" cx="100" cy="100" strokeWidth="1.2" /></>;
  if (kind === 1) return <path strokeWidth="3" strokeLinejoin="round" d={`${Array.from({ length: 36 }, (_, i) => { const a = (i / 36) * 2 * Math.PI; return `${i ? "A8.4 8.4 0 0 1 " : "M"}${(100 + Math.cos(a) * 93).toFixed(1)} ${(100 + Math.sin(a) * 93).toFixed(1)}`; }).join("")}A8.4 8.4 0 0 1 193 100`} />;
  if (kind === 2) return <><circle r="94" cx="100" cy="100" strokeWidth="7" strokeDasharray="3.1 3.05" /><circle r="89" cx="100" cy="100" strokeWidth="1.5" /></>;
  return <circle r="93" cx="100" cy="100" strokeWidth="6.5" />;
}

/** A round ink stamp. Without a day it is only the place where one goes. */
export function Stamp({ place, park, on }: { place: string; park: StampPark; on: string | null }) {
  const id = useId();
  const names = lines(place);
  return (
    <svg viewBox="0 0 200 200" aria-hidden="true">
      <g fill="none" stroke="currentColor">{on ? <Edge kind={Math.floor(chance(place, 3) * 4)} /> : <circle r="95" cx="100" cy="100" strokeWidth="2" strokeDasharray="7 6" />}</g>
      {park.shape && <path className="stamp-shape" transform={names.length > 1 ? "translate(56 65) scale(.88)" : "translate(50 60)"} d={park.shape} />}
      {names.map((name, i) => {
        const r = (names.length > 1 ? 77 : 74) - i * 14.5;
        return <g key={i}><path id={`${id}${i}`} d={arc(r, -112, 112)} fill="none" /><text fontSize={fit(name, r, 205, names.length > 1 ? 13.5 : 17)}><textPath href={`#${id}${i}`} startOffset="50%">{name}</textPath></text></g>;
      })}
      <path id={`${id}park`} d={arc(85, 238, 122)} fill="none" />
      <text fontSize={fit(park.name, 85, 104, 13.5)}><textPath href={`#${id}park`} startOffset="50%">{park.name}</textPath></text>
      {on && <text className="stamp-day" x="100" y="110">{stampDay(on)}</text>}
    </svg>
  );
}

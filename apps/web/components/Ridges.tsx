import type { CampPlan } from "@parks/core/camp";
import { DAYS_AHEAD } from "@parks/core/campsites";
import * as d3 from "d3";
import { type Ref, useImperativeHandle, useMemo, useRef } from "react";

import { aheadName, goneBy, placeOf } from "@/lib/camping";
import { MONTHS } from "@/lib/format";

const WIDTH = 420;
const LEFT = 44;
const STEP = 27;
const TALL = 62;
const TOP = 48;
const PLOT = WIDTH - LEFT - 8;

/** Moves the day without React, as it does so 60 times a second. */
export type RidgeHand = { at: (days: number) => void };

/**
 * A range of hills, one for each month. Each climbs from far ahead to the day
 * itself, as high as the nights that were taken by then.
 */
export function Ridges({ plan, far, month, onMonth, ref }: { plan: CampPlan; /** Days ahead at the left edge. */ far: number; month: number | null; onMonth: (month: number) => void; ref: Ref<RidgeHand> }) {
  const day = useRef<SVGGElement>(null);
  const lit = useRef<SVGRectElement>(null);
  const rows = useMemo(() => {
    const line = d3.area<number>().x((days) => LEFT + placeOf(days, far) * PLOT).y0(0).curve(d3.curveMonotoneX);
    const days = [far, ...DAYS_AHEAD.filter((entry) => entry < far)];
    return Object.entries(plan.months).map(([name, booked], i) => ({ month: Number(name), booked, y: TOP + i * STEP, path: line.y1((entry) => (-goneBy(booked, entry) / 100) * TALL)(days)! }));
  }, [plan, far]);
  const tall = TOP + (rows.length - 1) * STEP + 26;
  const chosen = rows.find((row) => row.month === month);
  useImperativeHandle(ref, () => ({
    at(days) {
      const x = LEFT + placeOf(days, far) * PLOT;
      if (!chosen || !day.current) return;
      const y = chosen.y - (goneBy(chosen.booked, days) / 100) * TALL;
      day.current.setAttribute("transform", `translate(${x.toFixed(1)} 0)`);
      lit.current!.setAttribute("width", x.toFixed(1));
      day.current.querySelector("circle")!.setAttribute("cy", y.toFixed(1));
    },
  }), [chosen, far]);
  const marks = ([[330, "11 months"], [180, "6 months"], [90, "3 months"], [30, "1 month"], [7, "1 week"], [0, "arrive"]] as const).filter(([days]) => days < far * 1.01 && days > (days && far > 200 ? 8 : -1));
  return (
    <svg className={`ridges ${month ? "picked" : ""}`} viewBox={`0 0 ${WIDTH} ${tall}`} role="group" aria-label="Months">
      <defs><linearGradient id="embers" x1="0" x2="1"><stop offset="0" stopColor="#5c2308" /><stop offset=".55" stopColor="#d4611a" /><stop offset="1" stopColor="#ffb35c" /></linearGradient></defs>
      {marks.map(([days, label]) => <text key={days} className="ahead" x={LEFT + placeOf(days, far) * PLOT} y={tall - 4} textAnchor={days === 0 ? "end" : days > far * 0.9 ? "start" : "middle"}>{label}</text>)}
      {rows.map(({ month: row, booked, y, path }, i) => (
        <g key={row} className="ridge" transform={`translate(0 ${y})`} style={{ "--i": i } as React.CSSProperties} role="button" tabIndex={0} aria-pressed={row === month}
          aria-label={`${MONTHS[row - 1]}, ${booked.taken}% taken${booked.half === null ? "" : `, half of it ${aheadName(booked.half)} ahead`}`}
          onClick={() => onMonth(row)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onMonth(row); } }}>
          <rect x="0" y={-STEP} width={WIDTH} height={STEP} fill="transparent" />
          <path d={path} /><text x="0" y="-5">{MONTHS[row - 1]!.slice(0, 3)}</text>
        </g>
      ))}
      {/* The chosen month comes to the front, and glows as far as its nights are taken. */}
      {chosen && <g key={`hill-${chosen.month}`} className="hill" transform={`translate(0 ${chosen.y})`} aria-hidden="true"><path className="unlit" d={chosen.path} /><path d={chosen.path} clipPath="url(#so-far)" /></g>}
      {chosen && <clipPath id="so-far"><rect ref={lit} x="0" y={-TALL - 4} width="0" height={TALL + 8} /></clipPath>}
      {chosen && <g ref={day} className="the-day" aria-hidden="true"><line y1="0" y2={tall - 20} /><circle r="6" /></g>}
    </svg>
  );
}

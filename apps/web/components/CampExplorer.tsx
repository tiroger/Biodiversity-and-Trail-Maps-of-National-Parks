"use client";

import "mapbox-gl/dist/mapbox-gl.css";

import type { Camp, CampPlan, Campsite } from "@parks/core/camp";
import { useSearchParams } from "next/navigation";
import { type CSSProperties, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { CampMap, type Fire } from "@/lib/camp-map";
import { adviceOf, aheadName, bestOf, chanceOf, choicesAt, daysAt, farthest, fits, goneBy, isOpen, lightsOf, planOf, roomiest, rowNote, siteLink, siteName } from "@/lib/camping";
import { choosePark, isInside, useChosenPark } from "@/lib/chosen";
import { count, MONTHS, webLink } from "@/lib/format";
import { calm } from "@/lib/grow";
import { intoSight } from "@/lib/in-sight";
import type { HelperAnswer, HelperPick, Need } from "@/lib/helper-answer";
import { asking, useAsking, useTold } from "@/lib/asking";
import { AskField } from "./Ask";
import { CloseButton, useEscape } from "./CloseButton";
import { PageTone } from "./PageTone";
import { ParkPicker } from "./ParkPicker";
import { type RidgeHand, Ridges } from "./Ridges";
import type { SiteColor } from "./Tone";

type CampPark = { id: string; name: string; color: SiteColor | null; longitude: number; latitude: number };
type Props = { parks: CampPark[]; /** Parks without a campground on NPS's list. */ bare: CampPark[]; camps: Camp[] };
type Place = { park: string | null; camp: string | null };
/** What the helper said about camping. `park` is there when all its picks are in one. */
type Answer = Omit<HelperAnswer, "picks"> & { asked: string; park: string | null; picks: { camp: Camp; site: HelperPick["site"] }[] };

const addressOf = ({ park, camp }: Place) => (camp ? `/camp?at=${camp}` : park ? `/camp?park=${park}` : "/camp");
const shortCamp = (name: string) => name.replace(/ (Campground|Camping|Campsites?)$/i, "");

/** Follows the address, so a campground can be linked to and the browser's own Back button works. */
function Address({ onChange }: { onChange: (place: Place) => void }) {
  const params = useSearchParams();
  const [park, camp] = [params.get("park"), params.get("at")];
  useLayoutEffect(() => onChange({ park, camp }), [park, camp, onChange]);
  return null;
}
export function CampExplorer(props: Props) {
  // Coming from another page, the address is known from the start. The page that is made ahead of time cannot know it.
  const [inside] = useState(isInside);
  return inside ? <Arriving {...props} /> : <Explorer {...props} first={null} />;
}
function Arriving(props: Props) {
  const params = useSearchParams();
  const [first] = useState<Place>({ park: params.get("park"), camp: params.get("at") });
  return <Explorer {...props} first={first} />;
}

function Explorer({ parks, bare, camps, first }: Props & { first: Place | null }) {
  const [asked, setAsked] = useState<Place | null>(first);
  const [month, setMonth] = useState<number | null>(null);
  const [needs, setNeeds] = useState<ReadonlySet<Need>>(new Set());
  const [loaded, setLoaded] = useState<CampPlan | null>(null);
  const [lost, setLost] = useState<string | null>(null);
  const [siteId, setSiteId] = useState<string | null>(null);
  const [near, setNear] = useState<string | null>(null);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const dropAnswer = () => { setAnswer(null); asking.leaveCamping(); };
  /** The site to open once its campground is there. */
  const wanted = useRef<string | null>(null);
  const holder = useRef<HTMLDivElement>(null);
  const map = useRef<CampMap | null>(null);

  const camp = camps.find(({ id }) => id === asked?.camp) ?? null;
  const park = parks.find(({ id }) => id === (camp?.park_id ?? asked?.park)) ?? null;
  const plan = camp && loaded?.id === camp.id ? loaded : null;
  const site = plan?.sites.find(({ id }) => id === siteId) ?? null;
  const here = useMemo(() => camps.filter(({ park_id }) => park_id === park?.id), [camps, park]);
  const stored = useChosenPark();
  const campless = park ? null : bare.find(({ id }) => id === stored) ?? null;
  const read = asked !== null;
  useEffect(() => { if (read && (park || !campless)) choosePark(park?.id ?? null); }, [read, park, campless]);

  const follow = useCallback((place: Place) => { setAsked(place); setSiteId(wanted.current); wanted.current = null; setNear(null); }, []);
  const go = (place: Place) => { asking.close(); history.pushState(null, "", addressOf(place)); };
  /** From a campground back to the picks it came from, or to its park. */
  const leaveCamp = () => go({ park: answer ? answer.park : here.length > 1 ? park!.id : null, camp: null });
  function back() {
    if (site) return setSiteId(null);
    if (camp) return leaveCamp();
    if (answer) return dropAnswer();
    if (park) return go({ park: null, camp: null });
    if (campless) return choosePark(null);
    setMonth(null);
  }
  useEscape(back);

  // The map calls back long after it was made, so it goes through a ref.
  const calls = { onPark: (id: string) => { dropAnswer(); const own = camps.filter(({ park_id }) => park_id === id); go({ park: id, camp: own.length === 1 ? own[0]!.id : null }); }, onCamp: (id: string) => go({ park: null, camp: id }), onSite: (id: string | null) => setSiteId(id) };
  const latest = useRef(calls);
  useLayoutEffect(() => { latest.current = calls; });
  useLayoutEffect(() => {
    const made = new CampMap(holder.current!, { onPark: (id) => latest.current.onPark(id), onCamp: (id) => latest.current.onCamp(id), onSite: (id) => latest.current.onSite(id) });
    map.current = made;
    return () => { made.destroy(); map.current = null; };
  }, []);

  useLayoutEffect(() => {
    if (!camp?.plots) return;
    let current = true;
    planOf(camp.id).then((next) => { if (current) { setLoaded(next); setLost(null); } }, () => { if (current) setLost(camp.id); });
    return () => { current = false; };
  }, [camp]);

  // While there is an answer, only its fires burn.
  const burning = useMemo(() => answer && new Set(answer.picks.flatMap(({ camp: { id, park_id } }) => [id, park_id])), [answer]);
  const told = useTold();
  const parksBurning = burning ?? told;
  const answered = told !== null;
  useEffect(() => { if (answered) intoSight(holder.current!); }, [answered]);
  const parkFires = useMemo(() => parks.map(({ id, name, longitude, latitude }): Fire => {
    const own = camps.filter(({ park_id }) => park_id === id);
    return { id, name, at: own.length === 1 ? [own[0]!.longitude, own[0]!.latitude] : [longitude, latitude], size: 0.62 + Math.min(1, Math.sqrt(own.reduce((sum, { sites }) => sum + (sites ?? 0), 0)) / 34) * 0.75, out: parksBurning?.size ? !parksBurning.has(id) : !own.some((entry) => isOpen(entry, month)) };
  }), [parks, camps, month, parksBurning]);
  const campFires = useMemo(() => here.filter(({ id }) => id !== camp?.id || !camp.plots).map((entry): Fire => ({
    id: entry.id, name: shortCamp(entry.name), at: [entry.longitude, entry.latitude], size: 0.7 + Math.min(1, Math.sqrt(entry.sites ?? 0) / 17) * 0.6, out: burning?.size ? !burning.has(entry.id) : !isOpen(entry, month), hush: Boolean(burning?.size) && !burning!.has(entry.id),
  })), [here, camp, month, burning]);
  useLayoutEffect(() => { map.current?.setFires("park", park ? [] : parkFires, null); }, [park, parkFires]);
  useLayoutEffect(() => { map.current?.setFires("camp", campFires, camp?.id ?? null); }, [campFires, camp]);
  useLayoutEffect(() => { map.current?.point(near); }, [near, campFires, parkFires]);

  useLayoutEffect(() => { map.current?.setSites(plan?.sites ?? []); }, [plan]);
  const spots = useMemo(() => (camp && plan ? plan.sites.flatMap(({ at }) => (at ? [at] : [])) : []), [camp, plan]);
  const waits = Boolean(camp?.plots) && !plan && lost !== camp?.id;
  useLayoutEffect(() => {
    if (!map.current || waits) return;
    if (camp) map.current.toCamp(spots.length > 1 ? spots : [-1, 1].map((side) => [camp.longitude + side * 0.003, camp.latitude + side * 0.002]));
    else if (park) map.current.toPark(here.map(({ longitude, latitude }) => [longitude, latitude]));
    else if (read) map.current.toCountry();
  }, [camp, park, here, spots, waits, read]);

  // Only what has a button here, so nothing is left out without a way to change it.
  const wants = useMemo(() => new Set(plan ? choicesAt(plan).map(({ id }) => id).filter((id) => needs.has(id)) : []), [plan, needs]);
  const lights = useMemo(() => (plan && month ? lightsOf(plan, month) : new Map<string, number | null>()), [plan, month]);
  const best = useMemo(() => (plan && month ? bestOf(plan, month, wants).slice(0, 5) : []), [plan, month, wants]);
  useLayoutEffect(() => { map.current?.setLights(lights); }, [lights]);
  useLayoutEffect(() => { const byId = new Map(plan?.sites.map((entry) => [entry.id, entry])); map.current?.setFits((id) => fits(byId.get(id)!, wants)); }, [plan, wants]);
  useLayoutEffect(() => { map.current?.mark(new Set(best.map(({ id }) => id)), siteId ?? near); }, [best, siteId, near, plan]);

  function open(entry: Campsite) { setSiteId(entry.id); if (entry.at) map.current?.toSite(entry.at); }
  const toggle = (need: Need) => setNeeds((now) => { const next = new Set(now); if (!next.delete(need)) next.add(need); return next; });
  const point = (id: string) => ({ onPointerEnter: () => setNear(id), onPointerLeave: () => setNear(null), onFocus: () => setNear(id), onBlur: () => setNear(null) });
  function take(asked: string, { picks, month: meant, ...rest }: HelperAnswer) {
    const known = picks.flatMap(({ camp: id, site: picked }) => { const found = camps.find((entry) => entry.id === id); return found ? [{ camp: found, site: picked }] : []; });
    const places = new Set(known.map(({ camp: { park_id } }) => park_id));
    const only = places.size === 1 ? [...places][0]! : null;
    setAnswer({ ...rest, month: meant, asked, picks: known, park: only });
    if (meant) setMonth(meant);
    setNeeds(new Set(rest.needs));
    if (known.length && only !== (park?.id ?? null)) go({ park: only, camp: null });
  }
  function openPick({ camp: { id }, site: picked }: Answer["picks"][number]) { wanted.current = picked?.id ?? null; go({ park: null, camp: id }); }
  const { camping } = useAsking();
  const shownAnswer = useRef<typeof camping>(null);
  useLayoutEffect(() => {
    if (!camping || camping === shownAnswer.current || !read) return;
    shownAnswer.current = camping;
    take(camping.asked, camping.answer);
  });
  const ask = <AskField month={month} hint="A shady tent site in August" />;
  const level = camp ? camp.id : answer ? `answer ${answer.asked}` : park ? park.id : campless ? "bare" : "all";
  // What comes next starts at its top, also when a row far down was chosen.
  const shown = useRef(level);
  useLayoutEffect(() => {
    if (shown.current === level) return;
    shown.current = level;
    const night = holder.current!.parentElement!.parentElement!.offsetTop;
    if (scrollY > night) scrollTo({ top: night, behavior: "instant" });
  }, [level]);
  const room = month && !park ? roomiest(camps, month).slice(0, 7) : [];
  return (
    <>
      <Suspense><Address onChange={follow} /></Suspense>
      <PageTone color={park?.color ?? null} />
      <div className="camp over-wide">
        <div className="night">
          <div ref={holder} className="night-map" role="region" aria-label={camp ? `Map of ${camp.name}` : park ? `Campgrounds in ${park.name}` : "Campgrounds in the national parks"} />
          {site && <SiteCard key={site.id} site={site} month={month} onClose={() => setSiteId(null)} />}
        </div>
        <section className="camp-side" aria-live="polite">
          {(park || campless || answer) && <CloseButton onClose={() => { setSiteId(null); if (camp) leaveCamp(); else if (answer) dropAnswer(); else if (park) go({ park: null, camp: null }); else choosePark(null); }} />}
          <div key={level} className="camp-level reveal">
            {camp && park ? (
              <>
                <div><h1 className="title">{shortCamp(camp.name)}</h1><p className="lead">{camp.sites ? `${count(camp.sites, "site")} in ${park.name}` : park.name}</p></div>
                {plan && Object.keys(plan.months).length > 0 && <Nights key={plan.id} plan={plan} month={month} map={map} onMonth={setMonth} />}
                {plan && choicesAt(plan).length > 0 && (
                  <div className="needs" role="group" aria-label="What you need">
                    {choicesAt(plan).map(({ id, label }) => <button key={id} type="button" className="quiet" aria-pressed={needs.has(id)} onClick={() => toggle(id)}>{label}</button>)}
                    <span className="fitting" role="status">{wants.size > 0 && `${plan.sites.filter((entry) => fits(entry, wants)).length} fit`}</span>
                  </div>
                )}
                {month && best.length > 0 && (
                  <div>
                    <h2>Best chances</h2>
                    <ul className="camp-rows">{best.map((entry) => (
                      <li key={entry.id}><button type="button" aria-pressed={entry.id === siteId} onClick={() => open(entry)} {...point(entry.id)}><span>{siteName(entry)}</span><span>{chanceOf(entry, month)}</span></button></li>
                    ))}</ul>
                  </div>
                )}
                {webLink(camp.book) ? <a className="button" href={camp.book!} target="_blank" rel="noreferrer">Check your dates</a> : <p>First come, first served.</p>}
              </>
            ) : answer ? (
              <>
                <h1 className="title helper-says">{answer.say || "Try these."}</h1>
                {answer.picks.length > 0 && <ul className="camp-rows">{answer.picks.map((pick) => (
                  <li key={pick.site?.id ?? pick.camp.id}><button type="button" onClick={() => openPick(pick)} {...point(answer.park ? pick.camp.id : pick.camp.park_id)}>
                    <span>{pick.site ? siteName(pick.site) : shortCamp(pick.camp.name)} <small>{[pick.site && shortCamp(pick.camp.name), !answer.park && parks.find(({ id }) => id === pick.camp.park_id)?.name].filter(Boolean).join(", ")}</small></span>
                    <span>{adviceOf(pick.camp, pick.site, answer.month)}</span>
                  </button></li>
                ))}</ul>}
                {ask}
              </>
            ) : park ? (
              <>
                <h1 className="title">{park.name}</h1>
                {ask}
                <MonthBars camps={here} month={month} onMonth={setMonth} />
                <ul className="camp-rows">{here.map((entry) => (
                  <li key={entry.id} className={isOpen(entry, month) ? undefined : "is-shut"}><button type="button" onClick={() => go({ park: null, camp: entry.id })} {...point(entry.id)}><span>{shortCamp(entry.name)}</span><span>{rowNote(entry, month)}</span></button></li>
                ))}</ul>
              </>
            ) : campless ? (
              <><h1 className="title">{campless.name}</h1><p className="lead">No campgrounds here.</p></>
            ) : (
              <>
                <h1 className="title">Where shall we camp?</h1>
                {ask}
                <MonthBars tall camps={camps} month={month} onMonth={setMonth} />
                <div className="camp-picker"><ParkPicker parks={parks} value={null} onChange={latestPark}><span className="picker-words">Choose a park</span></ParkPicker></div>
                {room.length > 0 && (
                  <div key={month}>
                    <h2>Most room in {MONTHS[month! - 1]}</h2>
                    <ul className="camp-rows">{room.map((entry) => (
                      <li key={entry.id}><button type="button" onClick={() => go({ park: null, camp: entry.id })} {...point(entry.park_id)}><span>{shortCamp(entry.name)} <small>{parks.find(({ id }) => id === entry.park_id)?.name}</small></span><span>{100 - entry.taken[month! - 1]!}% free</span></button></li>
                    ))}</ul>
                  </div>
                )}
              </>
            )}
          </div>
        </section>
      </div>
    </>
  );
  function latestPark(id: string) { calls.onPark(id); }
}


/** The year in camping: how many campgrounds are open in each month. */
function MonthBars({ tall = false, camps, month, onMonth }: { tall?: boolean; camps: Camp[]; month: number | null; onMonth: (month: number | null) => void }) {
  const open = MONTHS.map((_, i) => camps.filter((camp) => isOpen(camp, i + 1)).length);
  const most = Math.max(...open, 1);
  return (
    <div className={`month-bars ${tall ? "tall" : ""}`} role="group" aria-label="Month">
      {open.map((n, i) => (
        <button key={i} type="button" aria-pressed={month === i + 1} aria-label={`${MONTHS[i]}, ${count(n, "campground")} open`} onClick={() => onMonth(month === i + 1 ? null : i + 1)}>
          <span className="month-bar" style={{ "--high": n / most } as CSSProperties} /><span>{MONTHS[i]!.slice(0, 3)}</span>
        </button>
      ))}
    </div>
  );
}

/** How long the tents take to light up, from months ahead to the day itself. */
const PLAY = 5200;
/** One campground's months, and the days before the chosen one, which play by themselves and can be dragged. */
function Nights({ plan, month, map, onMonth }: { plan: CampPlan; month: number | null; map: React.RefObject<CampMap | null>; onMonth: (month: number) => void }) {
  const far = useMemo(() => farthest(plan), [plan]);
  const hand = useRef<RidgeHand>(null);
  const slider = useRef<HTMLInputElement>(null);
  const share = useRef<HTMLElement>(null);
  const when = useRef<HTMLSpanElement>(null);
  const frame = useRef(0);
  const [arrived] = useState(() => performance.now());
  const [turn, setTurn] = useState(0);
  const booked = month ? plan.months[month] : undefined;

  const show = useCallback((place: number) => {
    if (!booked || !slider.current) return;
    const days = daysAt(place, far);
    map.current?.setDays(days);
    hand.current?.at(days);
    slider.current.value = String(Math.round(place * 1000));
    const [percent, ahead] = [`${Math.round(goneBy(booked, days))}%`, days < 0.5 ? "on the day" : `${aheadName(days)} ahead`];
    slider.current.setAttribute("aria-valuetext", `${percent} taken ${ahead}`);
    share.current!.textContent = percent;
    when.current!.textContent = ahead;
  }, [booked, far, map]);
  useLayoutEffect(() => {
    if (!booked) { map.current?.setDays(Infinity); return; }
    if (calm()) return show(1);
    show(0);
    let start: number | undefined;
    // Just arrived, the map is still on its way down.
    const wait = Math.max(150, 3300 - (performance.now() - arrived));
    const step = (time: number) => {
      start ??= time + wait;
      const part = Math.min(1, Math.max(0, time - start) / PLAY);
      if (time >= start) show(part);
      if (part < 1) frame.current = requestAnimationFrame(step);
    };
    frame.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame.current);
  }, [booked, show, turn, arrived, map]);
  const pick = (next: number) => { if (next === month) setTurn(turn + 1); else onMonth(next); };
  return (
    <div className="nights">
      <Ridges plan={plan} far={far} month={booked ? month : null} onMonth={pick} ref={hand} />
      {booked && (
        <>
          <input ref={slider} type="range" className="days" aria-label="Days ahead" min="0" max="1000" defaultValue="0" onPointerDown={() => cancelAnimationFrame(frame.current)} onInput={(event) => { cancelAnimationFrame(frame.current); show(Number(event.currentTarget.value) / 1000); }} />
          <dl className="tally">
            <div><dt><strong ref={share} /></dt><dd>taken <span ref={when} /></dd></div>
            <div><dt><strong>{booked.again}%</strong></dt><dd>opened up again</dd></div>
          </dl>
        </>
      )}
      {!booked && <p className="soft">{month ? `No bookings in ${MONTHS[month - 1]}.` : "Pick a month."}</p>}
    </div>
  );
}

const WORDS = { any: "Tent or RV", tent: "Tents", rv: "RVs", walk_in: "Walk in with your tent", group: "Groups", cabin: "Cabin", horse: "Horses" } as const;
function SiteCard({ site, month, onClose }: { site: Campsite; month: number | null; onClose: () => void }) {
  const [broken, setBroken] = useState(false);
  const last = month ? site.months[month] : undefined;
  const facts = [
    WORDS[site.kind], site.people && `${site.people} people`, site.vehicle && ["any", "rv"].includes(site.kind) && `Up to ${site.vehicle} feet`, site.shade === "yes" ? "Shade" : site.shade === "no" && "No shade",
    site.electric === "yes" && "Power", site.campfire === "no" && "No campfires", site.pets === "no" && "No dogs", site.accessible && "Accessible",
  ].filter((fact) => typeof fact === "string");
  return (
    <section className="site-card" aria-label={siteName(site)}>
      <CloseButton onClose={onClose} />
      {site.photo && !broken && <figure><img src={site.photo.url} alt="" onError={() => setBroken(true)} className="arrives" /><figcaption className="credit">{site.photo.credit ? `Photo: ${site.photo.credit}` : "Photo: Recreation.gov"}</figcaption></figure>}
      <div>
        <h2>{siteName(site)}</h2>
        <p>{facts.join(". ")}.</p>
        {last && <p><strong>{chanceOf(site, month!)}</strong>{last[3] > 0 && `. Opened up again on ${count(last[3], "night")}`}.</p>}
        {site.reservable ? <a className="button" href={siteLink(site.id)} target="_blank" rel="noreferrer">Check your dates</a> : <p>First come, first served.</p>}
      </div>
    </section>
  );
}

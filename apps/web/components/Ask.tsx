"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { type CSSProperties, type FormEvent, type PointerEvent, type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";

import { fileAhead } from "@/lib/ahead";
import { asking, useAsking, useTold } from "@/lib/asking";
import { chosenPark, lookFor, onChosenPark } from "@/lib/chosen";
import { duration, parkPhoto, photoCredit, shortName, stateNames } from "@/lib/format";
import type { Try } from "@/lib/facts";
import { type HelperAnswer, LONGEST_QUESTION } from "@/lib/helper-answer";
import { useJournal } from "@/lib/journal";
import { groupOf, titleOf } from "@/lib/life-names";
import { hush, say } from "@/lib/speak";
import { siteName } from "@/lib/camping";
import { CloseButton } from "./CloseButton";
import { tint } from "./Icon";
import { type ParkName, PhotoAnswer } from "./PhotoAnswer";
import { SwapPhoto } from "./SwapPhoto";
import { Voice } from "./Voice";

const Flame = () => <svg viewBox="0 0 40 48" aria-hidden="true"><path className="flame" d="M20 1C23 11 35 17 35 31A15 15 0 0 1 5 31C5 23 10 21 12 13 16 16 18 11 20 1Z" /><path className="heart" d="M20 20C22 26 28 28 28 36A8 8 0 0 1 12 36C12 31 17 29 20 20Z" /></svg>;

/** In the header of every page. There only where the site has a helper. */
export function AskButton() {
  const { helper } = useJournal();
  const { open } = useAsking();
  return helper && <button type="button" className="ask-open" aria-expanded={open} aria-controls="ask-panel" onClick={open ? asking.close : asking.open}><Flame /><span>Ask</span></button>;
}

/** Opens the phone's photos or its camera. */
function Camera() {
  const { busy } = useAsking();
  return (
    <label className="ask-camera">
      <input type="file" className="visually-hidden" accept="image/*" aria-label="What is in our photo?" disabled={busy}
        onClick={(event) => { if (!asking.mayLook()) event.preventDefault(); }}
        onChange={(event) => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ""; if (file) void asking.look(file); }} />
      <svg viewBox="0 0 32 28" aria-hidden="true"><path d="M2 6H9L12 2H20L23 6H30V26H2Z" /><circle cx="16" cy="15.5" r="5.75" /></svg>
    </label>
  );
}

/** Where a question is typed: in the panel, and on the camp page. */
export function AskField({ month = null, hint, shown, camera }: { month?: number | null; hint: string; camera?: boolean; /** What stands in the field. Without it, the last question. */ shown?: string }) {
  const { helper } = useJournal();
  const { busy, problem, question } = useAsking();
  const field = useRef<HTMLInputElement>(null);
  const text = shown ?? question;
  // A question that came from elsewhere, such as an example, is shown here too.
  useLayoutEffect(() => { if (field.current && field.current.value !== text) field.current.value = text; }, [text]);
  if (!helper) return null;
  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const typed = field.current!.value.trim();
    if (typed.length < 2) return;
    // The keyboard of a phone would lie over the answer.
    if (matchMedia("(hover: none)").matches) field.current!.blur();
    if (shown !== undefined) field.current!.value = "";
    void asking.send(typed, month);
  }
  return (
    <form className={`ask ${camera ? "has-camera" : ""}`} onSubmit={send} aria-busy={busy}>
      <input ref={field} type="text" aria-label="Your question" placeholder={hint} defaultValue={text} maxLength={LONGEST_QUESTION} autoComplete="off" enterKeyHint="send" readOnly={busy} required onFocus={(event) => event.currentTarget.select()} />
      {camera && <Camera />}
      <button type="submit" className="button" aria-label={busy ? "Looking" : undefined}><span>Ask</span><Flame /></button>
      <p role="status">{problem}</p>
    </form>
  );
}

/** The page is about to change because of the answer, and the answer stays with it. */
let staying = false;

/** Sits in the layout, so every page has the same one. */
export function Ask({ tries, parks }: { tries: Try[]; parks: ParkName[] }) {
  const { open, camping } = useAsking();
  const { account, shared, signing, helper } = useJournal();
  const router = useRouter();
  const path = usePathname();
  const signedIn = account === "in" && shared;
  useEffect(() => { if (signedIn && helper) asking.resume(); }, [signedIn, helper]);
  // The first photos can take a second to come. They are fetched once the page itself is done.
  useEffect(() => {
    if (!helper) return;
    const fetchThem = () => { for (const { photo } of tries) if (photo) fileAhead(parkPhoto(photo.url, 960)); };
    const whenIdle = () => { (window.requestIdleCallback ?? setTimeout)(fetchThem); };
    if (document.readyState === "complete") return whenIdle();
    addEventListener("load", whenIdle, { once: true });
    return () => removeEventListener("load", whenIdle);
  }, [helper, tries]);
  const wasSigning = useRef(signing);
  useEffect(() => { if (wasSigning.current && !signing && !signedIn) asking.giveUp(); wasSigning.current = signing; }, [signing, signedIn]);
  // The camp page shows these better than a list can: on its map.
  useEffect(() => {
    if (!camping || path === "/camp") return;
    const parks = new Set(camping.answer.picks.map(({ park }) => park));
    router.push(parks.size === 1 ? `/camp?park=${[...parks][0]}` : "/camp");
    // Only for a new answer. Leaving the camp page later must not lead back to it.
  }, [camping]); // eslint-disable-line react-hooks/exhaustive-deps
  // It makes way for whatever is opened on the page, and for another page.
  useEffect(() => onChosenPark(() => { if (chosenPark() && !staying) asking.close(); }), []);
  const last = useRef(path);
  useEffect(() => {
    if (last.current !== path && !staying) asking.close();
    last.current = path;
    staying = false;
  }, [path]);
  const [shown, setShown] = useState(open);
  if (open && !shown) setShown(true);
  return shown && <AskPanel open={open} tries={tries} parks={parks} path={path} />;
}

/** How much of each band shows, in hundredths of the height. Each lies over the end of the one before, so they only have to move. */
function places(count: number, pointed: number, picked: number | null, open: boolean): CSSProperties[] {
  // Closed, they lie on one pile. They fan out as the panel opens.
  if (!open && picked === null) return Array.from({ length: count }, () => ({ "--top": 0, "--seen": 100 / count }) as CSSProperties);
  // The one that was picked fills the panel, and the ones on top of it slide away.
  if (picked !== null) return Array.from({ length: count }, (_, i) => ({ "--top": i <= picked ? 0 : 100, "--seen": i === picked ? 100 : 100 / count }) as CSSProperties);
  const shares = Array.from({ length: count }, (_, i) => (i === pointed ? 1.7 : i ? 1 : 1.2));
  const all = shares.reduce((sum, share) => sum + share, 0);
  let top = 0;
  return shares.map((share) => { const at = { "--top": (top / all) * 100, "--seen": (share / all) * 100 } as CSSProperties; top += share; return at; });
}

/** Lies where every page has its side, and leaves the rest of the page alive. On a phone it is a sheet over the lower half. */
function AskPanel({ open, tries, parks, path }: { open: boolean; tries: Try[]; parks: ParkName[]; path: string }) {
  const { answer, asked, busy, question, near, problem, photo: shot } = useAsking();
  const { person, looker } = useJournal();
  const router = useRouter();
  const told = useTold();
  const panel = useRef<HTMLElement>(null);
  const talk = useRef<HTMLDivElement>(null);
  const [pointed, setPointed] = useState(-1);
  const idle = !busy && !answer;
  const picked = idle ? null : tries.findIndex((entry) => entry.question === (busy ? question : asked));
  const bands = places(tries.length, pointed, picked, open);

  useEffect(() => {
    const own = panel.current!;
    if (!open) return;
    // On a phone the keyboard would cover what there is to choose from.
    (matchMedia("(hover: none)").matches ? own : own.querySelector("input")!).focus({ preventScroll: true });
    // Before anything on the page hears it: what lies on top closes first.
    const press = (event: KeyboardEvent) => { if (event.key === "Escape" && !document.querySelector("dialog[open]")) { event.stopPropagation(); asking.close(); } };
    addEventListener("keydown", press, true);
    return () => {
      removeEventListener("keydown", press, true);
      hush();
      if (own.contains(document.activeElement)) document.querySelector<HTMLElement>(".ask-open")?.focus({ preventScroll: true });
    };
  }, [open]);
  // Read aloud when it is new, and not each time the panel opens.
  const heard = useRef(answer);
  useEffect(() => {
    if (answer !== heard.current && answer?.say && person?.read_aloud) say(answer.say);
    heard.current = answer;
  }, [answer, person]);
  useLayoutEffect(() => { talk.current!.scrollTop = 0; }, [answer, busy]);
  // The photo ends under the first words, so the animal is not behind them. Each keeps its own height while the next one covers it.
  const scene = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const words = talk.current!.querySelector<HTMLElement>(".ask-asked");
    const shown = scene.current?.querySelector<HTMLImageElement>("img:last-child");
    if (!words || !shown) return;
    // In the family's own photo, the animal can be anywhere.
    const own = shown.src.startsWith("blob:");
    const fit = () => { shown.style.height = `${Math.round(words.getBoundingClientRect().top - panel.current!.getBoundingClientRect().top + talk.current!.scrollTop + (own ? 56 : 96))}px`; };
    fit();
    const watcher = new ResizeObserver(fit);
    watcher.observe(talk.current!);
    return () => watcher.disconnect();
  });

  const rows = answer ? rowsOf(answer) : [];
  const row = rows.find(({ key }) => key === near) ?? rows.find(({ photo }) => photo) ?? rows[0];
  const band = picked !== null && picked >= 0 ? tries[picked]!.photo : null;
  const photo = (row?.photo ? row : rows.find((entry) => entry.photo))?.photo ?? null;
  const seen: Row["photo"] = photo ?? band;
  return (
    <section id="ask-panel" ref={panel} className={`${open ? "open" : ""} ${idle ? "idle" : ""} ${seen || shot ? "" : "no-scene"}`} inert={!open} role="dialog" aria-label="Ask about the parks" aria-busy={busy} tabIndex={-1}>
      <div className="ask-scene">
        <ul className="ask-bands" inert={!idle} onPointerLeave={() => setPointed(-1)}>
          {tries.map((entry, i) => (
            <li key={entry.question} style={{ ...bands[i], "--i": i } as CSSProperties}>
              {entry.photo && <img className="arrives" src={parkPhoto(entry.photo.url, 960)} alt="" ref={(photo) => { if (photo?.complete && photo.naturalWidth) photo.dataset.here ??= "still"; }} />}
              <button type="button" onClick={() => asking.send(entry.question)} onPointerMove={(event) => { if (event.pointerType === "mouse") setPointed(i); }} onFocus={(event) => { if (event.currentTarget.matches(":focus-visible")) setPointed(i); }} onBlur={() => setPointed(-1)}><span>{entry.question}</span></button>
            </li>
          ))}
        </ul>
        {(shot || (answer && seen)) && <div ref={scene} className="ask-photo"><SwapPhoto src={shot ? shot.url : parkPhoto(seen!.url, 960)} alt={shot ? "Your photo" : seen!.alt} from={null} /></div>}
      </div>
      <div className="ask-shade" />
      <div ref={talk} className="ask-talk" aria-live="polite">
        {busy
          ? <div key={question} className="ask-words reveal"><span className="ask-fire"><Flame /></span><h2 className="ask-says">{shot ? shot.waking ? "Just waking up…" : "Let me look…" : question}</h2></div>
          : answer && (shot ? <div key={answer.say} className="ask-words reveal"><PhotoAnswer photo={shot} answer={answer} near={near} parks={parks} /></div> : (
            <div key={`${asked} ${answer.say}`} className="ask-words reveal">
              <div><p className="ask-asked">{asked}</p><h2 className="ask-says" data-long={answer.say.length > 110 || undefined}>{answer.say || "Look at these."}</h2></div>
              {told && !["/", "/camp"].includes(path) && <button type="button" className="outline" onClick={() => { staying = true; router.push("/"); }}>On the map</button>}
              {row?.sound && <div key={row.key} style={tint(groupOf(row.group!).color)}><Voice sound={row.sound} onPlay={() => {}} /></div>}
              {rows.length > 0 && <Rows rows={rows} on={rows.length > 1 ? row!.key : null} />}
              <p className="credit">{seen && <>{seen.page ? <a href={seen.page} target="_blank" rel="noreferrer">{photoCredit(seen.credit)}</a> : photoCredit(seen.credit)}. </>}Claude can be wrong. Check with the park.</p>
            </div>
          ))}
      </div>
      <AskField camera={looker} hint={busy ? "" : answer ? "And then?" : looker ? "Ask, or show a photo" : "What do you want to know?"} shown={busy || (answer && !problem) ? "" : question} />
      <Grab />
      <CloseButton onClose={asking.close} />
    </section>
  );
}

/** On a phone the sheet can be pulled down. */
function Grab() {
  const drag = useRef<{ y: number; at: number; time: number; speed: number } | null>(null);
  const sheetOf = (event: PointerEvent<HTMLElement>) => event.currentTarget.parentElement!;
  function end(event: PointerEvent<HTMLElement>) {
    const now = drag.current;
    drag.current = null;
    if (!now) return;
    const { style, offsetHeight } = sheetOf(event);
    style.transition = "";
    style.translate = "";
    // A quick flick counts for more than where the finger stopped.
    if (now.at + now.speed * 180 > offsetHeight * 0.35) asking.close();
  }
  return <div className="ask-grab" aria-hidden="true"
    onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); drag.current = { y: event.clientY, at: 0, time: event.timeStamp, speed: 0 }; sheetOf(event).style.transition = "none"; }}
    onPointerMove={(event) => {
      const now = drag.current;
      if (!now) return;
      const at = Math.max(0, event.clientY - now.y);
      now.speed = (at - now.at) / Math.max(1, event.timeStamp - now.time);
      now.at = at;
      now.time = event.timeStamp;
      sheetOf(event).style.translate = `0 ${at}px`;
    }} onPointerUp={end} onPointerCancel={end} />;
}

type Row = { key: string; name: string; note: string; href: string; away?: true; look?: string; photo: { url: string; alt: string; credit: string; page?: string } | null; group?: string; sound?: HelperAnswer["species"][number]["sound"] };
/** The park whose tree shows this species: the one on the page, one from the answer, or the first that has it. */
function homeOf(parks: string[], answer: HelperAnswer): string | undefined {
  const near = [chosenPark(), ...answer.parks.map(({ id }) => id)];
  return near.find((id) => id && parks.includes(id)) ?? parks[0];
}
function rowsOf(answer: HelperAnswer): Row[] {
  return [
    ...answer.species.map((entry): Row => ({
      key: entry.id, name: titleOf(entry), note: entry.parks.length === 1 ? "1 park" : `${entry.parks.length} parks`, href: `/life/${homeOf(entry.parks, answer) ?? ""}`, look: entry.id, group: entry.group, sound: entry.sound,
      photo: entry.picture && { url: entry.picture.url, alt: titleOf(entry), credit: entry.picture.credit, page: entry.picture.page },
    })),
    ...answer.parks.map((park): Row => ({ key: park.id, name: shortName(park.name), note: stateNames(park.states), href: `/parks/${park.id}`, photo: park.photo })),
    ...answer.things.map((thing): Row => ({ key: thing.id, name: thing.title, note: duration(...thing.minutes) ?? "", href: thing.url, away: true, photo: null })),
    ...answer.picks.map(({ camp, name, site }): Row => ({ key: site?.id ?? camp, name: site ? siteName(site) : name, note: site ? name : "", href: `/camp?at=${camp}`, photo: null })),
  ];
}

/** Pointed at, a row shows its photo, and the page lights up its parks. */
function Rows({ rows, on }: { rows: Row[]; on: string | null }) {
  const point = (key: string) => ({ onPointerEnter: () => asking.point(key), onFocus: () => asking.point(key) });
  const inside = ({ name, note }: Row): ReactNode => <><span>{name}</span><span>{note}</span></>;
  return (
    <ul className="camp-rows">{rows.map((entry) => (
      <li key={entry.key} className={entry.key === on ? "on" : undefined}>{entry.away
        ? <a href={entry.href} target="_blank" rel="noreferrer" {...point(entry.key)}>{inside(entry)}</a>
        : <Link href={entry.href} {...point(entry.key)} onClick={() => { if (entry.look) lookFor(entry.look); asking.close(); }}>{inside(entry)}</Link>}</li>
    ))}</ul>
  );
}

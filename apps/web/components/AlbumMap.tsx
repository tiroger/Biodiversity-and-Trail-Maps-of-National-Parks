"use client";

import { type CSSProperties, useEffect, useLayoutEffect, useMemo, useRef, useState, ViewTransition } from "react";

import { type AlbumPhoto, picture, pictureAhead } from "@/lib/album";
import { count, monthName } from "@/lib/format";
import { isInside } from "@/lib/chosen";
import { calm } from "@/lib/grow";
import { journal, useJournal } from "@/lib/journal";
import { FRAME, settle, type Spot } from "@/lib/settle";
import { trail, wayOf } from "@/lib/trail";
import { Arrivals } from "./Arrivals";
import { CloseButton, useEscape } from "./CloseButton";
import type { AlbumPark, Chapter, Way } from "./FamilyAlbum";
import { PageTone } from "./PageTone";
import { shade } from "./Tone";
import { Trail } from "./Trail";

type Props = {
  parks: AlbumPark[]; land: string; insets: { id: string; name: string; x: number; y: number; box: number; path: string }[]; chapters: Chapter[];
  account: "unknown" | "off" | "out" | "in"; status: "waiting" | "ready" | "none" | "unreachable"; way: Way; added: string | null; /** Chosen on another page. */ here: AlbumPark | null; onClose: () => void; onShow: (key: string, place: Way["place"]) => void;
};
type Stack = { park: AlbumPark; chapters: Chapter[]; /** The one it opens: a new one first, then the last visit. */ first: Chapter; photos: AlbumPhoto[] };

/** Matches the stylesheet: on narrower screens the map follows the photos as they are swiped. */
const isNarrow = () => matchMedia("(max-width: 64rem)").matches;
const middle = ({ x, y, w, h }: Spot) => [x + w / 2, y + h / 2] as const;

/** The photos land in the order of the visits, but only the first time the map is shown. */
const landed = new Set<boolean>();

/** Every park the family has photos of, as a small pile of prints on the map. */
export function AlbumMap({ parks, land, insets, chapters, account, status, way, added, here, onShow, onClose }: Props) {
  /** On a phone the map comes closer once somebody swipes through the photos, and is still there after a visit. */
  const [close, setClose] = useState(() => way.key !== null && isNarrow());
  const [lit, setLit] = useState(close ? way.key : null);
  /** Shown to visitors in place of a family's own photos. */
  const example = account === "out" || account === "off";
  const [fresh] = useState(!landed.has(example));
  /** The prints land once the page has arrived. */
  const [arriving] = useState(isInside);
  const strip = useRef<HTMLOListElement>(null);
  useEffect(() => { if (chapters.length) landed.add(example); }, [chapters.length, example]);

  const { trail: family } = useJournal();
  const { stacks, wide, narrow, lines } = useMemo(() => {
    const all = [...Map.groupBy(chapters, (chapter) => chapter.park.id).values()].map((own): Stack => {
      const [first] = own as [Chapter];
      return { park: first.park, chapters: own, first, photos: [first.cover, ...first.photos.filter((photo) => photo !== first.cover && photo.width >= photo.height), ...first.photos].slice(0, 3) };
    });
    // Smaller as there are more of them, so they always fit.
    const side = (most: number, share: number) => Math.min(most, Math.sqrt((FRAME.width * FRAME.height * share) / Math.max(1, all.length)));
    const lay = (size: number) => new Map(settle(all.map(({ park }) => park), Math.round(size), 12).map((spot, i) => [all[i]!.park.id, spot]));
    const [wide, narrow] = [lay(side(78, .25)), lay(side(130, .3))];
    // Every visit is on the way, also one without photos.
    const own = new Map(parks.map((park) => [park.id, park]));
    const order = wayOf(example ? chapters.toReversed().map((chapter) => ({ park_id: chapter.park.id })) : family).filter((id) => own.has(id));
    const place = (spots: Map<string, Spot>, id: string) => { const spot = spots.get(id); const { x, y } = own.get(id)!; return spot ? middle(spot) : [x, y] as const; };
    return { stacks: all, wide, narrow, lines: order.length > 1 && all.length ? [wide, narrow].map((spots) => trail(order.map((id) => place(spots, id)))) : [] };
  }, [chapters, parks, family, example]);
  const been = useMemo(() => new Set(family.map((stop) => stop.park_id)), [family]);

  const visits = chapters.filter((chapter) => !chapter.waiting);
  const waiting = chapters.filter((chapter) => chapter.waiting);
  const inOrder = chapters.toSorted((a, b) => (a.start_on < b.start_on ? -1 : a.start_on > b.start_on ? 1 : 0));
  // The large photo of the one pointed at, or in the middle on a phone, is likely to be next.
  const likely = chapters.find((chapter) => chapter.key === lit) ?? chapters[0];
  useEffect(() => { if (!likely) return; const soon = setTimeout(() => pictureAhead(likely.cover), 120); return () => clearTimeout(soon); }, [likely]);
  const total = visits.reduce((sum, { photos }) => sum + photos.length, 0);
  const pointed = chapters.find((chapter) => chapter.key === lit);
  /** The chosen park, when there is no photo of it to open. */
  const bare = here && !wide.has(here.id) ? here : null;
  const looked = close && pointed ? middle(narrow.get(pointed.park.id)!) : bare && isNarrow() ? [bare.x, bare.y] as const : null;
  useEscape(() => { if (here) onClose(); });
  const zoom = looked ? 1.75 : 1;
  const towards = (at: number, size: number) => Math.max(88 - 100 * zoom, Math.min(12, 50 - (at / size) * 100 * zoom));

  // Coming back, the card that was opened is in sight again, so its photo has somewhere to land.
  useLayoutEffect(() => {
    const row = strip.current;
    const card = row?.querySelector<HTMLElement>(`[data-key="${way.key}"]`);
    if (!row || !card) return;
    if (isNarrow() || card.offsetLeft < row.scrollLeft || card.offsetLeft + card.offsetWidth > row.scrollLeft + row.clientWidth) row.scrollLeft = card.offsetLeft + card.offsetWidth / 2 - row.clientWidth / 2;
    // The keyboard goes on from the visit that was left.
    card.querySelector("button")!.focus({ preventScroll: true });
  }, [way.key]);

  /** Only a person's own swipe moves the map. */
  const swiped = useRef(false);
  const waits = useRef(0);
  function follow() {
    if (!swiped.current || !isNarrow() || waits.current) return;
    waits.current = requestAnimationFrame(() => {
      waits.current = 0;
      const row = strip.current;
      if (!row) return;
      const centre = row.scrollLeft + row.clientWidth / 2;
      const nearest = [...row.children as HTMLCollectionOf<HTMLElement>].reduce((best, card) => (Math.abs(card.offsetLeft + card.offsetWidth / 2 - centre) < Math.abs(best.offsetLeft + best.offsetWidth / 2 - centre) ? card : best));
      setLit(nearest.dataset.key!);
      setClose(true);
    });
  }
  useEffect(() => () => cancelAnimationFrame(waits.current), []);

  const words = example ? (
    <>
      <p className="lead">{account === "out" ? "Your own photos, on the map. Only your family can see them." : "No photos here yet."}</p>
      {account === "out" && <button type="button" className="sun" onClick={() => journal.showAccount(true)}>Sign in to open yours</button>}
      <p className="soft note">These visits are an example.</p>
    </>
  ) : (status === "none" && !chapters.length) ? <p className="lead">No photos here yet.</p>
    : status === "unreachable" && !chapters.length ? <p className="lead">The album could not be reached. Check your internet and try again.</p>
      : status !== "waiting" ? (
        <>
          {bare && chapters.length > 0 ? <p className="lead">No photos of {bare.name} yet.</p> : visits.length > 0 && <p className="lead"><strong key={total} className="number">{total.toLocaleString("en-US")}</strong> {total === 1 ? "photo" : "photos"} from {count(visits.length, "visit")} to {count(new Set(visits.map(({ park }) => park.id)).size, "park")}, since {visits.at(-1)!.start_on.slice(0, 4)}.</p>}
          {waiting.length > 0 && <>
            <p className={visits.length ? "soft" : "lead"}>{count(waiting.length, "visit")} {waiting.length === 1 ? "is" : "are"} waiting for you to look through.</p>
            <button type="button" className="sun" onClick={() => onShow(waiting[0]!.key, isNarrow() ? "strip" : "map")}>{visits.length ? "See the new photos" : "Start the album"}</button>
          </>}
          {!chapters.length && <p className="lead">No photos here yet.</p>}
        </>
      ) : <p className="lead fetching">Fetching your album.</p>;

  return (
    <div className={`album over-wide ${chapters.length && !example ? "with-photos" : ""} ${fresh ? "landing" : ""} ${arriving ? "after-page" : ""}`}>
      <Arrivals />
      <PageTone color={here?.color ?? null} />
      {here && <CloseButton onClose={onClose} />}
      <div className="journeys">
        <div className="album-words">
          <h1 className="title">Family album</h1>
          {words && <div className="album-says reveal">{words}</div>}
        </div>
        <div className="atlas-frame">
          <div className={`atlas ${lit ? "lighting" : ""}`} style={{ aspectRatio: `${FRAME.width} / ${FRAME.height}`, "--zoom": zoom, "--left": `${looked ? towards(looked[0], FRAME.width) : 0}%`, "--up": `${looked ? towards(looked[1], FRAME.height) : 0}%` } as CSSProperties}>
            <svg viewBox={`0 0 ${FRAME.width} ${FRAME.height}`} aria-hidden="true">
              <g className="land">
                <path d={land} />
                {insets.map((inset) => <g key={inset.id}><rect x={inset.x} y={inset.y} width={inset.box} height={inset.box} /><path d={inset.path} /></g>)}
              </g>
              <g className="others">{parks.map(({ id, x, y }) => !wide.has(id) && <rect key={id} className={been.has(id) ? "been" : undefined} x={x - 4.5} y={y - 4.5} width={9} height={9} />)}</g>
              {lines.map((line, i) => <Trail key={`${i} ${line}`} path={line} className={i ? "for-narrow" : "for-wide"} />)}
            </svg>
            {bare && <span className="whereabouts" style={{ left: `${bare.x / 10}cqw`, top: `${bare.y / 10}cqw` }}>{bare.name}</span>}
            {stacks.map(({ park, first, photos, chapters: own }) => {
              const [a, b] = [wide.get(park.id)!, narrow.get(park.id)!];
              // From 0 for the first visit to 1 for the last.
              const turn = inOrder.length > 1 ? inOrder.findIndex((chapter) => own.includes(chapter)) / (inOrder.length - 1) : 0;
              const named = way.place === "map" && own.some((chapter) => chapter.key === way.key);
              return (
                <button key={park.id} type="button" className={`pile ${first.waiting ? "waiting" : ""} ${pointed?.park === park ? "lit" : ""} ${own.some((chapter) => chapter.key === added) ? "added" : ""}`}
                  aria-label={`${park.name}, ${count(own.reduce((sum, chapter) => sum + chapter.photos.length, 0), "photo")}${first.waiting ? ", new" : ""}`}
                  style={{ "--x1": a.x / 10, "--y1": a.y / 10, "--s1": a.w / 10, "--x2": b.x / 10, "--y2": b.y / 10, "--s2": b.w / 10, "--land": `${Math.round(200 + turn * 1000)}ms` } as CSSProperties}
                  onPointerEnter={(event) => { if (event.pointerType === "mouse") setLit(first.key); }} onPointerLeave={(event) => { if (event.pointerType === "mouse") setLit(null); }}
                  onClick={() => onShow(first.key, "map")}>
                  {photos.slice(1).map((photo, i) => <span key={photo.id} className={`print under-${i + 1}`}><img className="arrives" src={picture(photo, "tiny")} alt="" /></span>)}
                  <span className="print top"><ViewTransition name={named ? "album-cover" : undefined} share="travel" default="none"><img className="arrives" src={picture(first.cover, "tiny")} alt="" /></ViewTransition></span>
                  <span className="label" aria-hidden="true">{park.name}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
      {chapters.length > 0 && (
        <ol className="strip" ref={strip} onTouchStart={() => { swiped.current = true; }} onWheel={() => { swiped.current = true; }} onKeyDown={() => { swiped.current = true; }} onScroll={follow} aria-label="Visits, the newest first">
          {chapters.map((chapter, i) => (
            <li key={chapter.key} data-key={chapter.key} className={chapter.key === lit ? "lit" : undefined} style={{ ...shade(chapter.park.color), "--i": Math.min(i, 8) } as CSSProperties}>
              <button type="button" onPointerEnter={(event) => { if (event.pointerType === "mouse") setLit(chapter.key); }} onPointerLeave={(event) => { if (event.pointerType === "mouse") setLit(null); }}
                onClick={(event) => {
                  // On a phone, a card at the side comes to the middle first.
                  const row = strip.current!;
                  const card = event.currentTarget.parentElement!;
                  const off = card.offsetLeft + card.offsetWidth / 2 - row.scrollLeft - row.clientWidth / 2;
                  if (isNarrow() && Math.abs(off) > card.offsetWidth / 2 && event.detail) row.scrollBy({ left: off, behavior: calm() ? "auto" : "smooth" });
                  else onShow(chapter.key, "strip");
                }}>
                <ViewTransition name={way.place === "strip" && way.key === chapter.key ? "album-cover" : undefined} share="travel" default="none"><img className="arrives" src={picture(chapter.cover, "small")} alt="" /></ViewTransition>
                {chapter.waiting && <span className="mark">New</span>}
                <span className="words"><strong>{chapter.park.name}</strong><span>{monthName(chapter.start_on)}</span><span>{count(chapter.photos.length, "photo")}</span></span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

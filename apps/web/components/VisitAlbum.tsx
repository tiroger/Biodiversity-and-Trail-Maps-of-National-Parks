"use client";

import { byDay, type LoosePhoto } from "@parks/core/album";
import type { JournalRecord } from "@parks/core/journal";
import Link from "next/link";
import { type CSSProperties, startTransition, useEffect, useLayoutEffect, useMemo, useRef, useState, ViewTransition } from "react";

import { type AlbumPhoto, picture, pictureAhead } from "@/lib/album";
import { clockName, count, daysName, monthName, weekday } from "@/lib/format";
import { journal, type Member, type Sighting } from "@/lib/journal";
import { rows } from "@/lib/rows";
import { useTight } from "@/lib/tight";
import type { Tile } from "@/lib/wall";
import { Arrivals } from "./Arrivals";
import { CloseButton, useEscape } from "./CloseButton";
import type { Chapter, Way } from "./FamilyAlbum";
import { Face } from "./Icon";
import { PageTone } from "./PageTone";
import { openPhotos, type Shot } from "./PhotoViewer";
import { Tick } from "./Tick";
import { shade } from "./Tone";

type Props = {
  chapter: Chapter; members: Member[]; records: JournalRecord[]; next: Chapter | null; way: Way;
  onShow: (key: string, place: Way["place"]) => void; onClose: () => void;
  onAdd: (chapter: Chapter, kept: LoosePhoto[], people: string[], out: string[]) => void;
  onTakeOut: (chapter: Chapter, ids: string[], forGood: boolean) => void;
};
const names = new Intl.ListFormat("en");
const FIRST = 12;
const NOBODY: ReadonlySet<string> = new Set();
const place = (tile: Tile, n: number) => ({ [`--x${n}`]: tile.x, [`--y${n}`]: tile.y, [`--w${n}`]: tile.w, [`--h${n}`]: tile.h });

/** One visit: its cover fills the screen, and its photos follow day by day. A new one is looked through here first. */
export function VisitAlbum({ chapter, members, records, next, way, onShow, onClose, onAdd, onTakeOut }: Props) {
  const { park, photos, cover, visit, waiting, example } = chapter;
  const [changing, setChanging] = useState(false);
  const [out, setOut] = useState(NOBODY);
  /** Everyone is taken to have been there, unless the visit already says who was. */
  const [absent, setAbsent] = useState<ReadonlySet<string>>(() => (waiting && visit ? new Set(members.filter((member) => !visit.member_ids.includes(member.id)).map((member) => member.id)) : NOBODY));
  const title = useRef<HTMLHeadingElement>(null);
  const choosing = waiting || changing;
  const days = useMemo(() => byDay(photos), [photos]);
  const shots = useMemo(() => photos.map((photo): Shot => ({ small: picture(photo, "small"), large: picture(photo, "large"), caption: photo.alt ?? clockName(photo.taken_at), credit: photo.credit })), [photos]);
  const order = useMemo(() => new Map(photos.map((photo, i) => [photo.id, i])), [photos]);
  const finds = records.filter((record): record is Sighting => record.type === "sighting" && record.visit_id === visit?.id);
  const isThere = (member: Member) => (waiting ? !absent.has(member.id) : visit?.member_ids.includes(member.id) ?? false);
  const there = members.filter(isThere);
  const kept = photos.length - out.size;
  /** Going on to the next visit, its photo is the one that travels, and this one stays behind. */
  const leaving = way.place === "next" && way.from === chapter.key;

  // Readers of the page hear where they are, and the keyboard starts here.
  useEffect(() => title.current?.focus({ preventScroll: true }), []);

  // The first photos come with the page. The rest follow a few at a time once the cover has landed, so a big visit opens as smoothly as a small one.
  const [shown, setShown] = useState(FIRST);
  useEffect(() => {
    if (shown >= photos.length) return;
    const later = setTimeout(() => startTransition(() => setShown(shown + FIRST)), shown === FIRST ? 750 : 50);
    return () => clearTimeout(later);
  }, [shown, photos.length]);
  // The photo that travels is the one already on the screen. The large one is unpacked aside and covers it after the landing.
  const [landed, setLanded] = useState(false);
  useEffect(() => { const later = setTimeout(() => setLanded(true), 700); return () => clearTimeout(later); }, []);
  useEffect(() => pictureAhead(cover), [cover]);
  const nextCover = next?.cover;
  useEffect(() => { if (!nextCover) return; const later = setTimeout(() => pictureAhead(nextCover), 2500); return () => clearTimeout(later); }, [nextCover]);

  const flip = (set: ReadonlySet<string>, id: string) => { const now = new Set(set); if (!now.delete(id)) now.add(id); return now; };
  function done() {
    if (waiting) return onAdd(chapter, photos.filter((photo) => !out.has(photo.id)), there.map((member) => member.id), [...out]);
    if (out.size) onTakeOut(chapter, [...out], true);
    setOut(NOBODY);
    setChanging(false);
  }

  useEscape(onClose);
  useTight(title, chapter.key);
  useLayoutEffect(() => {
    // Its cover is another photo than the park's own, so on the way to or from another page one fades into the other.
    const { dataset } = document.documentElement;
    dataset.trades = chapter.key;
    return () => { setTimeout(() => { if (dataset.trades === chapter.key) delete dataset.trades; }, 1200); };
  }, [chapter.key]);
  return (
    <article className={`visit ${choosing ? "choosing" : ""}`}>
      <Arrivals />
      <PageTone color={park.color} />
      <header className="cover over" style={shade(park.color)}>
        <ViewTransition name={`park-photo-${park.id}`} share="travel of-park" default="none"><div className="cover-photo">
        <ViewTransition name={leaving ? undefined : "album-cover"} share="travel widens" default="none">
          <div className="cover-photo">
            <img src={picture(cover, "small")} alt="" fetchPriority="high" />
            {landed && <img className="covering" src={picture(cover, "large")} alt="" onLoad={({ currentTarget: photo }) => { const show = () => photo.classList.add("in"); photo.decode().then(show, show); }} />}
          </div>
        </ViewTransition>
        </div></ViewTransition>
        <div className="cover-shade" />
        <CloseButton onClose={onClose} />
        <div className="cover-words">
          <ViewTransition name={waiting && visit ? undefined : `park-name-${park.id}`} share="travel-words" default="none"><h1 ref={title} tabIndex={-1} className="title">{waiting && visit ? `More from ${park.name}` : park.name}</h1></ViewTransition>
          <p className="lead">{daysName(chapter.start_on, chapter.end_on)}. {count(photos.length, "photo")}.</p>
          {choosing ? (
            <div className="who-was" role="group" aria-label="Who was there?">
              <p>Who was there?</p>
              {members.map((member) => (
                <button key={member.id} type="button" className="who" aria-pressed={isThere(member)}
                  onClick={() => (waiting ? setAbsent(flip(absent, member.id)) : journal.togglePresence(visit!.id, member.id))}><Face picture={member.picture} />{member.nickname}</button>
              ))}
              <button type="button" className="quiet" onClick={() => journal.edit("new")}>{members.length ? "Someone else" : "Add an explorer"}</button>
            </div>
          ) : there.length > 0 && <p className="who-went">{there.map((member) => <Face key={member.id} picture={member.picture} />)}<span>{names.format(there.map((member) => member.nickname))}</span></p>}
        </div>
      </header>

      {days.map(([day, own]) => {
        const seen = finds.filter((find) => find.on === day);
        return (
          <section key={day} className="day" aria-label={weekday(day)}>
            <div className="day-words">
              <h2>{weekday(day)}</h2>
              {seen.length > 0 && <p className="soft">Found: {names.format([...new Set(seen.map((find) => find.label))])}.</p>}
            </div>
            <Rows photos={own}>
              {(photo) => {
                const [i, taken] = [order.get(photo.id)!, clockName(photo.taken_at)];
                if (i >= shown) return null;
                return (
                  <>
                    <button type="button" className="photo-button" aria-haspopup="dialog" title="See it full screen" onClick={(event) => openPhotos(shots, i, event.currentTarget.querySelector("img"))}>
                      <img className="arrives" src={picture(photo, "small")} alt={photo.alt ?? `Photo from ${taken}`} loading={i < 8 ? "eager" : "lazy"} />
                    </button>
                    {choosing && <button type="button" className="keep" aria-pressed={!out.has(photo.id)} aria-label={`Keep the photo from ${taken}`} onClick={() => setOut(flip(out, photo.id))}><span>{!out.has(photo.id) && <Tick />}</span></button>}
                  </>
                );
              }}
            </Rows>
          </section>
        );
      })}

      {choosing ? (
        <div className="choose-bar" role="group" aria-label="Your choice">
          <p><strong key={kept} className="number">{kept}</strong> of {count(photos.length, "photo")}. <span>{out.size ? "The rest are deleted here, but not from your photo library." : "Tap a tick to leave a photo out."}</span></p>
          {!waiting && <button type="button" className="quiet" onClick={() => { setOut(NOBODY); setChanging(false); }}>Cancel</button>}
          {waiting && !members.length ? <button type="button" className="sun" onClick={() => journal.edit("new")}>Say who was there</button>
            : <button type="button" className="sun" disabled={!there.length || (waiting && !kept)} onClick={done}>{waiting ? "Add to the album" : "Done"}</button>}
        </div>
      ) : (
        <div className="visit-more">
          <Link className="button" href={`/parks/${park.id}`}>Explore {park.name}</Link>
          {!example && <><button type="button" className="quiet" onClick={() => setChanging(true)}>Change this visit</button>
          <button type="button" className="quiet" onClick={() => { if (confirm(`Take all ${photos.length} photos out of the album? They will wait to be looked through again.`)) onTakeOut(chapter, photos.map((photo) => photo.id), false); }}>Take it out of the album</button></>}
        </div>
      )}

      {next && !choosing && (
        <button type="button" className="next-visit" style={shade(next.park.color)} onClick={() => onShow(next.key, "next")}>
          <ViewTransition name={leaving ? "album-cover" : undefined} share="travel" default="none"><img className="arrives" src={picture(next.cover, "small")} alt="" loading="lazy" /></ViewTransition>
          <span className="words"><span>Next in the album</span><strong>{next.park.name}</strong><span>{monthName(next.start_on)}</span></span>
        </button>
      )}
    </article>
  );
}

/** Whole photos, edge to edge. */
function Rows({ photos, children }: { photos: AlbumPhoto[]; children: (photo: AlbumPhoto) => React.ReactNode }) {
  const [wide, middle, phone] = useMemo(() => {
    const ratios = photos.map(({ width, height }) => width / height);
    return [rows(ratios, "wide"), rows(ratios, "middle"), rows(ratios, "phone")] as const;
  }, [photos]);
  return (
    <ul className="wall" style={{ "--tall-wide": wide.height, "--tall-middle": middle.height, "--tall-phone": phone.height } as CSSProperties}>
      {photos.map((photo, i) => <li key={photo.id} className="tile" style={{ ...place(wide.tiles[i]!, 1), ...place(middle.tiles[i]!, 2), ...place(phone.tiles[i]!, 3) } as CSSProperties}>{children(photo)}</li>)}
    </ul>
  );
}

"use client";

import { coverOf, type LoosePhoto, photosOf, suggestVisits } from "@parks/core/album";
import { useSearchParams } from "next/navigation";
import { startTransition, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, ViewTransition } from "react";
import { flushSync } from "react-dom";

import { type AlbumPhoto, leaveOut, useAlbum } from "@/lib/album";
import { choosePark, chosenPark, isInside } from "@/lib/chosen";
import type { ExampleVisit } from "@/lib/example";
import { journal, useJournal, type Visit } from "@/lib/journal";
import { AlbumMap } from "./AlbumMap";
import type { SiteColor } from "./Tone";
import { VisitAlbum } from "./VisitAlbum";

export type AlbumPark = { id: string; name: string; color: SiteColor | null; x: number; y: number };
/** One visit in the album, or photos that wait to be looked through. */
export type Chapter = { key: string; park: AlbumPark; start_on: string; end_on: string; photos: AlbumPhoto[]; cover: AlbumPhoto; visit: Visit | null; waiting: boolean; /** Made up, for visitors who have not signed in. */ example?: boolean };
/** Where the cover photo travels from or to. Only that one place may share its name. */
export type Way = { place: "map" | "strip" | "next"; /** The visit that is opened or left. */ key: string | null; /** The visit it was opened from. */ from: string | null };
type Props = { parks: AlbumPark[]; land: string; insets: { id: string; name: string; x: number; y: number; box: number; path: string }[]; example: ExampleVisit[] };

const visitAt = (key: string) => `/album?visit=${encodeURIComponent(key)}`;

/** Follows the address, so a visit can be linked to and the browser's own Back button works. */
function Address({ onChange }: { onChange: (key: string | null, park: string | null) => void }) {
  const params = useSearchParams();
  const [key, park] = [params.get("visit"), params.get("park")];
  useLayoutEffect(() => onChange(key, park), [key, park, onChange]);
  return null;
}

let within: ReturnType<typeof setTimeout>;
/** Cuts a visit down to what is on the screen, in the same place. The browser fades a page as one picture, and a whole visit is a very tall one. */
function trim() {
  // Only from page to page do the map and the titles travel. Here the photo does.
  const { dataset } = document.documentElement;
  dataset.within = "";
  clearTimeout(within);
  within = setTimeout(() => { delete dataset.within; }, 1200);
  const page = document.querySelector<HTMLElement>(".visit");
  const box = page?.parentElement;
  if (!page || !box) return;
  // Words that are out of sight would otherwise travel through the picture on their way to the next page's.
  for (const part of page.querySelectorAll<HTMLElement>(".cover-words, .cover-shade, .unpick")) if (part.getBoundingClientRect().bottom <= 0) part.style.viewTransitionName = "none";
  const { top, bottom } = box.getBoundingClientRect();
  Object.assign(page.style, { position: "relative", top: `${-scrollY}px` });
  Object.assign(box.style, { height: `${Math.min(innerHeight, bottom) - top - scrollY}px`, overflow: "clip" });
  scrollTo({ top: 0, behavior: "instant" });
}

export function FamilyAlbum(props: Props) {
  // Coming from another page, the address is known from the start. The page that is made ahead of time cannot know it.
  const [inside] = useState(isInside);
  return inside ? <Arriving {...props} /> : <Album {...props} first={null} />;
}
function Arriving(props: Props) {
  const params = useSearchParams();
  const [first] = useState({ key: params.get("visit"), park: params.get("park") });
  return <Album {...props} first={first} />;
}

function Album({ parks, land, insets, example, first }: Props & { first: { key: string | null; park: string | null } | null }) {
  const { records, members, account, silent } = useJournal();
  const { photos: loose, status: fetched } = useAlbum();
  const status = account === "unknown" && silent ? "unreachable" : fetched;
  const [asked, setOpen] = useState<string | null>(first?.key ?? null);
  /** The park in the address, whose visit opens as soon as the photos are known. Undefined until the address is read. */
  const [wanted, setWanted] = useState<string | null | undefined>(first?.park ?? undefined);
  const [way, setWay] = useState<Way>({ place: "strip", key: null, from: null });
  /** A visit that has just changed its name or gone, kept on the screen until its photo has left. */
  const [held, setHeld] = useState<Chapter | null>(null);
  /** The visit that was just added, for a small welcome on the map. */
  const [added, setAdded] = useState<string | null>(null);
  const started = useRef(false);
  const shown = useRef<string | null>(null);
  const mapAt = useRef(0);

  /** Only once the server has said that nobody is signed in, so the family never sees it flash by. */
  const visiting = account === "out" || account === "off";
  const chapters = useMemo(() => {
    const known = new Map(parks.map((park) => [park.id, park]));
    if (visiting) return example.flatMap(({ park_id, cover, ...rest }): Chapter[] => { const park = known.get(park_id); return park ? [{ key: `example-${park_id}`, park, ...rest, cover: rest.photos[cover]!, visit: null, waiting: false, example: true }] : []; });
    // Shown once it is known which photos there are, so nothing changes places while the page opens.
    if (status === "waiting") return [];
    const there = loose && new Set(loose.map((photo) => photo.id));
    const visits = records.flatMap((visit): Chapter[] => {
      const park = visit.type === "visit" && known.get(visit.park_id);
      if (!park) return [];
      const photos = photosOf(records, visit.id).filter((photo) => !there || there.has(photo.id));
      const cover = coverOf(photos);
      return cover ? [{ key: visit.id, park, start_on: visit.start_on, end_on: visit.end_on, photos, cover, visit, waiting: false }] : [];
    });
    const waiting = suggestVisits(loose ?? [], records).flatMap(({ key, park_id, visit, photos, start_on, end_on }): Chapter[] => {
      const park = known.get(park_id);
      return park ? [{ key: `new-${key}`, park, start_on, end_on, photos, cover: coverOf(photos)!, visit, waiting: true }] : [];
    });
    return [...waiting, ...visits.toSorted((a, b) => (a.start_on < b.start_on ? 1 : -1))];
  }, [parks, records, loose, status, visiting, example]);

  // A park chosen on another page opens at its newest visit. The address then names that visit.
  const ready = visiting || status !== "waiting";
  const newest = wanted && !asked ? chapters.find((entry) => entry.park.id === wanted)?.key : undefined;
  /** The photos were known when the page opened, so it starts with that visit. Otherwise the visit opens out of the map. */
  const [early] = useState(first !== null && newest !== undefined);
  const open = asked ?? (early ? newest : null) ?? null;

  // React shows no movement for a change made by the Back button itself, so each change waits one moment.
  const follow = useCallback((key: string | null, park: string | null) => {
    if (!started.current || key === shown.current) { started.current = true; setOpen(key); setWanted(park); return; }
    setTimeout(() => { trim(); startTransition(() => { setOpen(key); setWanted(park); }); });
  }, []);
  useLayoutEffect(() => { shown.current = open; }, [open]);
  // Otherwise the browser's Back button first jumps to the top of the visit, and only then does its photo leave.
  useEffect(() => { history.scrollRestoration = "manual"; return () => { history.scrollRestoration = "auto"; }; }, []);
  // The page's place is set while the browser holds the old picture, so nobody sees it jump.
  useLayoutEffect(() => { scrollTo({ top: open ? 0 : mapAt.current, behavior: "instant" }); }, [open]);
  useEffect(() => { if (!open) return; const later = setTimeout(() => setAdded(null), 0); return () => clearTimeout(later); }, [open]);

  function show(key: string | null, place: Way["place"], about = key ?? open) {
    if (!open) mapAt.current = scrollY;
    flushSync(() => setWay({ place, key: about, from: open }));
    history.pushState(null, "", key ? visitAt(key) : "/album");
  }
  /** Back to the map, to the place it was opened from. */
  const close = () => show(null, way.place === "next" ? "strip" : way.place);

  async function add(chapter: Chapter, kept: LoosePhoto[], people: string[], out: string[]) {
    flushSync(() => setHeld(chapter));
    const key = journal.addPhotos({ park_id: chapter.park.id, visit: chapter.visit }, kept, people);
    setAdded(key);
    mapAt.current = 0; // The map is in sight, so everyone sees the photo land.
    show(null, "map", key);
    if (!await leaveOut(out)) journal.say("The photos you left out could not be deleted. They will be suggested again.");
  }
  function takeOut(chapter: Chapter, ids: string[], forGood: boolean) {
    const all = ids.length === chapter.photos.length;
    if (all) flushSync(() => setHeld(chapter));
    journal.takeOut(ids);
    if (forGood) void leaveOut(ids);
    if (all) close();
  }

  const at = chapters.findIndex((chapter) => chapter.key === open);
  const chapter = chapters[at] ?? (!visiting && held?.key === open ? held : null);
  useLayoutEffect(() => { if (newest) history.replaceState(null, "", visitAt(newest)); }, [newest]);
  // After signing in or out, the same park's other visit takes its place.
  const lost = ready && open !== null && !chapter;
  useEffect(() => { const park = chosenPark(); if (lost && park) history.replaceState(null, "", `/album?park=${park}`); }, [lost]);
  const chosen = chapter ? chapter.park.id : open ? undefined : wanted;
  useEffect(() => { if (chosen !== undefined) choosePark(chosen); }, [chosen]);
  const next = chapter && chapters.length > 1 ? chapters[(at + 1) % chapters.length]! : null;
  /** Going back, the visit is lifted off the map, which lies there already. A whole map that fades in is too much for a phone. */
  const goesOn = way.place === "next" && way.from === open;
  return (
    <>
      <Suspense><Address onChange={follow} /></Suspense>
      <ViewTransition key={chapter ? open : "map"} enter={chapter ? "page" : "beneath"} exit={chapter && !goesOn ? "lifts" : "page"} default="none">
        <div>
          {chapter
            ? <VisitAlbum chapter={chapter} members={members} records={records} next={next === chapter ? null : next} way={way} onShow={show} onClose={close} onAdd={add} onTakeOut={takeOut} />
            : <AlbumMap key={visiting ? "example" : "own"} parks={parks} land={land} insets={insets} chapters={chapters} account={account} status={status} way={way} added={added} here={parks.find((park) => park.id === wanted) ?? null} onShow={show} onClose={() => history.pushState(null, "", "/album")} />}
        </div>
      </ViewTransition>
    </>
  );
}

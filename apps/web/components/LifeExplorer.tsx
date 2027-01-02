"use client";

import type { LifeSpecies } from "@parks/core/life";
import * as d3 from "d3";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { type CSSProperties, type FormEvent, useEffect, useLayoutEffect, useMemo, useRef, useState, ViewTransition } from "react";

import { dayName, photoCredit, parkPhoto, parkShot, shortName, today } from "@/lib/format";
import { journal, useJournal } from "@/lib/journal";
import { type Great, greatTree, grownTree } from "@/lib/great-tree";
import { ABUNDANCE, CONSERVATION, GROUPS, kindOf, NEEDS_PROTECTION, orderName, titleOf } from "@/lib/life-names";
import { asking, useAsking, useTold } from "@/lib/asking";
import { choosePark, chosenPark, found as foundIt, useChosenPark, useLookedFor } from "@/lib/chosen";
import { calm } from "@/lib/grow";
import { intoSight } from "@/lib/in-sight";
import { hush, say } from "@/lib/speak";
import { speciesIn, speciesNow } from "@/lib/species";
import { growTree, type Leaf, type Tree } from "@/lib/tree-layout";
import { useTight } from "@/lib/tight";
import { TreeView } from "@/lib/tree-view";
import { CloseButton, useEscape } from "./CloseButton";
import { Fold } from "./Fold";
import { Icon, tint } from "./Icon";
import { PageTone } from "./PageTone";
import { ParkList } from "./ParkList";
import { ParkPicker } from "./ParkPicker";
import { PhotoButton, type Shot } from "./PhotoViewer";
import { SwapPhoto } from "./SwapPhoto";
import { Tick } from "./Tick";
import type { SiteColor } from "./Tone";
import { Voice } from "./Voice";

export type TreePark = { id: string; name: string; species: number; photos: { url: string; alt: string; credit: string }[]; color: SiteColor | null; x: number; y: number };
type Light = "heard" | "protect" | "found" | "only";
const LIGHTS: { id: Light; name: string }[] = [{ id: "heard", name: "You can hear it" }, { id: "protect", name: "Needs protection" }, { id: "found", name: "Found by you" }, { id: "only", name: "On no other park's list" }];

export function LifeExplorer({ parks, kinds, land, listsFrom, bare }: { parks: TreePark[]; /** Parks without a list, and so without a tree. */ bare: { id: string; name: string; color: SiteColor | null }[]; /** How many kinds of living things all the parks have together. */ kinds: number; land: string; listsFrom: string }) {
  const { person, sightings } = useJournal();
  const router = useRouter();
  /** From the address. Null for the great tree of every park. */
  const parkId = usePathname().split("/")[2] ?? null;
  const [great, setGreat] = useState<Great | null>(grownTree);
  /** The park that shines in the great tree. */
  const [near, setNear] = useState<string | null>(null);
  const [shown, setShown] = useState(parkId);
  /** Whether the tree has just changed places with the great one. */
  const [turned, setTurned] = useState(false);
  const [loaded, setLoaded] = useState<{ parkId: string; tree: Tree } | null>(() => { const species = parkId && speciesNow(parkId); return species ? { parkId, tree: growTree(species) } : null; });
  /** Its name came here from the last page, so it does not rise again. */
  const [first] = useState(parkId);
  const name = useRef<HTMLSpanElement>(null);
  const [failed, setFailed] = useState(false);
  const [focus, setFocus] = useState<string | null>(null);
  const [light, setLight] = useState<Light | null>(null);
  const [pinnedId, setPinnedId] = useState<string | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLElement>(null);
  const card = useRef<HTMLElement>(null);
  const view = useRef<TreeView | null>(null);
  const follow = useRef<LifeSpecies | null>(null);
  const ready = useRef(loaded?.parkId ?? null);
  /** Whether there is a tree on the screen. */
  const drawn = useRef(false);

  if (shown !== parkId) {
    setShown(parkId);
    setTurned(parkId === null || shown === null);
    setFailed(false);
    if (parkId === null) { setNear(null); setLoaded(null); setPinnedId(null); }
  }
  const park = parks.find((entry) => entry.id === parkId) ?? null;
  /** Chosen on another page, but it has no tree. */
  const stored = useChosenPark();
  const treeless = park ? null : bare.find((entry) => entry.id === stored) ?? null;
  useEffect(() => { if (parkId || !bare.some((entry) => entry.id === chosenPark())) choosePark(parkId); }, [parkId, bare]);
  const place = (id: string | null) => { const at = parks.findIndex((entry) => entry.id === id); return at < 0 ? null : at; };
  // Until the next park's list arrives, the last tree stays, and everything about it is still about that park.
  const treeId = loaded?.parkId ?? parkId ?? "";
  const tree = failed ? null : loaded?.tree ?? null;
  const waiting = loaded !== null && treeId !== parkId;
  const pinned = tree?.leaves.find((leaf) => leaf.species.id === pinnedId) ?? null;
  const found = useMemo(() => new Map(sightings.filter((entry) => entry.park_id === treeId).map((entry) => [entry.species_id!, entry])), [sightings, treeId]);
  const lights: Record<Light, (s: LifeSpecies) => boolean> = {
    heard: (s) => s.sound !== undefined, protect: (s) => NEEDS_PROTECTION.has(s.conservation), found: (s) => found.has(s.id), only: (s) => s.parks.length === 1,
  };
  const lit = light && (light !== "found" || found.size) ? light : null;
  /** What an answer is about shines in the tree. */
  const told = useTold();
  const { answer } = useAsking();
  const asked = told && answer?.species.length ? new Set(answer.species.map(({ id }) => id)) : null;
  const inTree = Boolean(asked && tree?.leaves.some(({ species }) => asked.has(species.id)));
  useEffect(() => { if (inTree) intoSight(stage.current!); }, [inTree]);

  // The canvas calls back long after it was made, so it goes through a ref.
  const choose = useRef<(leaf: Leaf | null) => void>(() => {});
  // React keeps back other effects until a page change has been seen to its end. The tree grows while the page is still changing.
  useLayoutEffect(() => { choose.current = (leaf) => { hush(); if (leaf) asking.close(); setPinnedId(leaf?.species.id ?? null); if (leaf && person?.read_aloud) say(aboutLeaf(leaf)); }; });
  useLayoutEffect(() => {
    const made = new TreeView(canvas.current!, tip.current!, (leaf) => choose.current(leaf));
    view.current = made;
    return () => { made.destroy(); view.current = null; hush(); };
  }, []);

  // From a park's page the great tree can wait until that park's own tree has grown.
  useLayoutEffect(() => {
    let current = true;
    const wait = setTimeout(() => greatTree().then((all) => {
      if (!current) return;
      // The page itself only changes once the last change has been seen to its end. The tree does not wait for that.
      if (parkId === null) view.current?.showAll(all, null);
      setGreat(all);
    }, () => { if (current && parkId === null) setFailed(true); }), parkId === null || great ? 0 : 2500);
    return () => { current = false; clearTimeout(wait); };
  }, [parkId, great]);

  useLayoutEffect(() => {
    if (parkId === null) return;
    let current = true;
    // It was ready when the page opened.
    if (ready.current === parkId) { ready.current = null; return; }
    ready.current = null;
    Promise.all([speciesIn(parkId), document.fonts.load('700 19px "Archivo Variable"'), document.fonts.load('400 13px "Atkinson Hyperlegible Next Variable"')]).then(([species]) => {
      if (!current) return;
      const next = growTree(species);
      const same = follow.current && next.leaves.find((leaf) => kindOf(leaf.species) === kindOf(follow.current!));
      follow.current = null;
      if (!same && !drawn.current) view.current?.show(next, { focus: null, pinned: null, lit: null, found: new Set() }, parks.findIndex((entry) => entry.id === parkId));
      setLoaded({ parkId, tree: next });
      setFocus(same ? same.group.id : null);
      setPinnedId(same ? same.species.id : null);
      setLight(null);
      setFailed(false);
    }, () => current && setFailed(true));
    return () => { current = false; };
  }, [parkId, parks]);

  useLayoutEffect(() => {
    if (parkId && tree) view.current?.show(tree, { focus, pinned, lit: inTree ? (s) => asked!.has(s.id) : lit && lights[lit], found: new Set(found.keys()) }, place(treeId)!);
    // Until a park's list is here, it shines in the great tree.
    else if (great) view.current?.showAll(great, place(parkId ?? near ?? (told?.size === 1 ? [...told][0]! : null)));
    drawn.current = Boolean((parkId && tree) || great);
  });
  useTight(name, park ? shortName(park.name) : "");
  useStage(stage, parkId !== null);

  function go(id: string, species: LifeSpecies | null = null) {
    hush();
    follow.current = species;
    setNear(id);
    if (parkId) router.replace(`/life/${id}`, { scroll: false });
    else router.push(`/life/${id}`, { scroll: false });
  }
  function close() { hush(); router.push("/life", { scroll: false }); }
  useEffect(() => { if (parkId) router.prefetch("/life"); }, [parkId, router]);
  useEscape(() => { if (pinned) choose.current(null); else if (parkId) close(); else if (treeless) choosePark(null); });
  function show(leaf: Leaf) {
    setFocus(leaf.group.id);
    choose.current(leaf);
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    requestAnimationFrame(() => (matchMedia("(max-width: 64rem)").matches ? card : stage).current?.scrollIntoView({ behavior: calm ? "auto" : "smooth" }));
  }
  // Somebody asked about it, and came here to see it.
  const wanted = useLookedFor();
  useEffect(() => {
    if (!wanted || !tree || treeId !== parkId) return;
    foundIt();
    const leaf = tree.leaves.find((entry) => entry.species.id === wanted);
    if (leaf) requestAnimationFrame(() => show(leaf));
  }); // `show` is made anew each time, and this does nothing until there is something to look for.
  function open(group: string | null) {
    setFocus(group);
    if (group && pinned && pinned.group.id !== group) choose.current(null);
  }
  function surprise() {
    const animals = tree!.leaves.filter((n) => n.species.common && !["plants", "fungi"].includes(n.group.id) && n !== pinned);
    // Choose a branch first, so a park's hundreds of birds do not win every time.
    const branches = [...d3.group(animals, (n) => n.group.id).values()];
    if (branches.length) show(d3.shuffle(d3.shuffle(branches)[0]!)[0]!);
  }
  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const field = event.currentTarget.elements.namedItem("name") as HTMLInputElement;
    const text = field.value.trim().toLowerCase();
    if (!text || !tree) return;
    const names = (n: Leaf) => [n.species.common, n.species.scientific].filter((name) => name !== null).map((name) => name.toLowerCase());
    const leaf = tree.leaves.find((n) => names(n).includes(text)) ?? tree.leaves.find((n) => names(n).some((name) => name.includes(text)));
    field.setCustomValidity(leaf ? "" : `Nothing called "${field.value}" is on this park's list.`);
    field.reportValidity();
    if (!leaf) {
      field.classList.remove("shake");
      void field.offsetWidth; // Lets it shake again.
      field.classList.add("shake");
    }
    if (leaf) { field.value = ""; show(leaf); }
  }
  function saw(leaf: Leaf) { journal.saw(leaf.species, treeId, () => view.current?.celebrate(leaf.species.id)); }

  const picture = park?.photos[0];
  const shining = parks.find((entry) => entry.id === near);
  const count = (id: string) => tree?.root.children.find((n) => n.key === id)?.leaves ?? 0;
  return (
    <div className={`life ${park ? "" : "all"}`}>
      <PageTone color={(park ?? treeless)?.color ?? null} />
      {(park || treeless) && <CloseButton onClose={park ? close : () => choosePark(null)} />}
      <header key={park ? "park" : "all"} className={`life-head ${turned ? "turned" : ""}`}>
        {!park ? (
          <>
            <ParkPicker parks={parks} value={null} onChange={(id) => go(id)}><span className="title rise" aria-hidden="true">{treeless ? shortName(treeless.name) : "Pick a park"}</span></ParkPicker>
            <p className="lead">{failed ? "The tree did not load. Check your connection and open this page again." : treeless && !shining ? "This park has no species list yet." : <><strong>{(shining?.species ?? kinds).toLocaleString("en-US")}</strong> kinds of living things{shining && ` in ${shortName(shining.name)}`}</>}</p>
          </>
        ) : <>
        <ParkPicker parks={parks} value={parkId} onChange={(id) => go(id)}><span key={park.id} className={`title ${park.id === first ? "" : "rise"}`} aria-hidden="true"><ViewTransition name={`park-name-${park.id}`} share="travel-words" default="none"><span ref={name} className="name-only">{shortName(park.name)}</span></ViewTransition></span></ParkPicker>
        <p className="lead">{failed ? "This park's list did not load. Check your connection and choose it again." : <><strong key={park.id} className="number">{park.species.toLocaleString("en-US")}</strong> kinds of living things are on this park&rsquo;s list. Every leaf is one of them.</>}</p>
        <Link href={`/parks/${parkId}`}>Plan a trip to {shortName(park.name)}</Link>
        </>}
      </header>

        <figure className={`stage ${waiting || failed ? "waiting" : ""}`} ref={stage} inert={waiting}>
          <canvas ref={canvas} tabIndex={park ? 0 : -1} role="img" aria-label={park ? `Tree of life for ${shortName(park.name)}` : "Tree of life for all the parks"} aria-describedby={park ? "tree-help" : undefined} />
          <div ref={tip} className="tip" hidden />
          <p id="tree-help" className="visually-hidden">Use the left and right arrow keys to move from leaf to leaf, and Enter to keep one open. Every species is also in the list below.</p>
        </figure>

        {!park && <aside><ParkList parks={parks} near={near} onNear={setNear} /></aside>}
        {park && <aside>
          {picture && (
            <figure className="photo">
              <ViewTransition name={`park-photo-${parkId}`} share="travel of-park" default="none">
                <PhotoButton shots={park.photos.map(parkShot)} first={0}><SwapPhoto src={parkPhoto(picture.url, 800)} alt={picture.alt} /></PhotoButton>
              </ViewTransition>
              <figcaption className="credit">{photoCredit(picture.credit)}</figcaption>
            </figure>
          )}
          <div className="tools">
            <button type="button" className="sun big" disabled={!tree || waiting} onClick={surprise}>Surprise me</button>
            <form onSubmit={search}>
              <input type="search" name="name" list="species-names" placeholder="Find a plant or animal" aria-label="Find a plant or animal" autoComplete="off" onChange={(event) => event.currentTarget.setCustomValidity("")} />
              <datalist id="species-names">{tree?.leaves.map((n) => n.species.common && <option key={n.key} value={n.species.common} />)}</datalist>
              {/* In Safari, Enter only closes the list of names. */}
              <button type="submit" className="quiet" disabled={!tree}>Find</button>
            </form>
          </div>
          <Fold open={pinned !== null} className="card-fold">
            {pinned && <SpeciesCard key={`${treeId}/${pinned.species.id}`} ref={card} leaf={pinned} family={tree!.leaves.filter((leaf) => leaf.parent === pinned.parent && leaf.species.picture)} parks={parks} here={treeId} land={land} seen={found.get(pinned.species.id) ?? null}
              nickname={person?.nickname ?? ""} onSaw={() => saw(pinned)} onFollow={(id) => go(id, pinned.species)} onPlay={(at) => view.current?.sing(pinned.species, at)} />}
          </Fold>
          <nav className="rows" aria-label="Branches">
            <button type="button" aria-pressed={!focus} style={tint("#f2f6ea")} onClick={() => open(null)}><span className="swatch" /><span>Whole tree</span><span className="count">{park.species.toLocaleString("en-US")}</span></button>
            {GROUPS.map((group) => (
              <button key={group.id} type="button" disabled={!count(group.id)} aria-pressed={focus === group.id} style={tint(group.color)} onClick={() => open(focus === group.id ? null : group.id)}>
                <span className="swatch" /><span>{group.name}</span><span className="count">{count(group.id) ? count(group.id).toLocaleString("en-US") : tree ? "none listed" : ""}</span>
              </button>
            ))}
          </nav>
          <div className="rows lights" role="group" aria-label="Light up leaves">
            {LIGHTS.map((entry) => {
              const n = tree ? d3.sum(tree.leaves, (leaf) => Number(lights[entry.id](leaf.species))) : 0;
              return <button key={entry.id} type="button" disabled={!n} aria-pressed={lit === entry.id} onClick={() => setLight(light === entry.id ? null : entry.id)}><span className="ring" /><span>{entry.name}</span><span className="count">{n ? n.toLocaleString("en-US") : "none"}</span></button>;
            })}
          </div>
        </aside>}

        {tree && <Deck key={treeId} tree={tree} found={found} onOpen={show} onSaw={saw} />}
        {park && <div className="life-foot">
          <p>Species lists as of {dayName(listsFrom)}. Scientists have searched some parks for insects and fungi much more than others, so a small branch can mean nobody has looked closely yet.</p>
          {tree && <WholeList key={treeId} tree={tree} />}
        </div>}
    </div>
  );
}

/** Going to a park and back, the tree slides to its new place, and the list is where it was. */
function useStage(stage: React.RefObject<HTMLElement | null>, inPark: boolean) {
  const before = useRef({ top: 0, scroll: 0 });
  const list = useRef(0);
  const was = useRef(inPark);
  useEffect(() => {
    history.scrollRestoration = "manual";
    const note = () => { before.current = { top: stage.current?.getBoundingClientRect().top ?? 0, scroll: scrollY }; };
    note();
    addEventListener("scroll", note, { passive: true });
    addEventListener("resize", note);
    return () => { history.scrollRestoration = "auto"; removeEventListener("scroll", note); removeEventListener("resize", note); };
  }, [stage]);
  useLayoutEffect(() => {
    if (was.current === inPark) return;
    was.current = inPark;
    const { top, scroll } = before.current;
    if (inPark) list.current = scroll;
    scrollTo({ top: inPark ? 0 : list.current, behavior: "instant" });
    const now = stage.current!.getBoundingClientRect().top;
    before.current = { top: now, scroll: scrollY };
    if (!calm()) stage.current!.animate([{ translate: `0 ${top - now}px` }, { translate: "0 0" }], { duration: 900, easing: "cubic-bezier(.3, 0, .1, 1)" });
  }, [stage, inPark]);
}

/** Short sentences, for children who are not reading yet. */
function aboutLeaf(leaf: Leaf): string {
  const s = leaf.species;
  const order = leaf.parent.parent!.order;
  const others = s.parks.length - 1;
  return [
    `${titleOf(s)}.`, `Look for it with the ${leaf.group.name.toLowerCase()}.`,
    order && orderName(order) !== order ? `Its branch is ${orderName(order).replace(/ and kin$/, " and their relatives")}.` : "",
    ABUNDANCE[s.abundance], CONSERVATION[s.conservation],
    others ? `${others === 1 ? "One other park has" : `${others} other parks have`} it too.` : "No other park has it on its list.",
  ].filter(Boolean).join(" ");
}

function Photo({ leaf, alt = "" }: { leaf: Leaf; alt?: string }) {
  const [broken, setBroken] = useState(false);
  if (broken) return <span className="no-photo"><Icon name={leaf.group.id} /></span>;
  return <img src={leaf.species.picture!.url} alt={alt} loading="lazy" className="arrives" onError={() => setBroken(true)} />;
}

function Credit({ picture }: { picture: NonNullable<LifeSpecies["picture"]> }) {
  return <small className="credit">Photo: <a href={picture.page} target="_blank" rel="noreferrer">{picture.credit}</a></small>;
}

/** Wikimedia makes this larger size too. The viewer keeps the small photo when there is none. */
const speciesShot = ({ species: s }: Leaf): Shot =>
  ({ small: s.picture!.url, large: s.picture!.url.replace("/500px-", "/960px-"), caption: titleOf(s), credit: `Photo: ${s.picture!.credit}`, page: s.picture!.page });

function SpeciesCard({ ref, leaf, family: relatives, parks, here, land, seen, nickname, onSaw, onFollow, onPlay }: {
  ref: React.Ref<HTMLElement>; leaf: Leaf; /** Everything in its family that has a photo, to swipe through. */ family: Leaf[]; parks: TreePark[]; here: string; land: string; seen: Parameters<typeof journal.takeBack>[0] | null; nickname: string; onSaw: () => void; onFollow: (id: string) => void; onPlay: (at: () => number | null) => void;
}) {
  const s = leaf.species;
  const [reading, setReading] = useState(false);
  const [near, setNear] = useState<string | null>(null);
  const has = new Set(s.parks.map((i) => parks[i]!.id));
  const family = leaf.parent;
  const order = family.parent!;
  const path: [string, number | null][] = [[leaf.group.name, null], [orderName(order.order), order.leaves], [`${family.family ?? "Unsorted"} family`, family.leaves]];
  return (
    <section ref={ref} className="card reveal" aria-live="polite" style={tint(leaf.group.color)}>
      {s.picture && <div className="card-photo"><PhotoButton shots={relatives.map(speciesShot)} first={relatives.indexOf(leaf)}><Photo leaf={leaf} alt={titleOf(s)} /></PhotoButton><Credit picture={s.picture} /></div>}
      <h2>{titleOf(s)}</h2>
      <p className="latin" lang={s.common ? "la" : undefined}>{s.common ? s.scientific : "Known only by its scientific name in this list"}</p>
      {s.sound && <Voice sound={s.sound} onPlay={onPlay} />}
      <div className="actions">
        {seen ? <span className="done"><Tick />Found</span> : <button type="button" className="sun" onClick={onSaw}>I saw it!</button>}
        <button type="button" className="outline" aria-pressed={reading} onClick={() => { if (reading) return hush(); say(aboutLeaf(leaf), () => setReading(false)); setReading(true); }}>{reading ? "Stop reading" : "Read it to me"}</button>
      </div>
      {seen && (
        <div className="seen">
          <label>{nickname} found it here on <input type="date" required max={today()} value={seen.on} onChange={(event) => journal.changeDay(seen, event.currentTarget.value)} /></label>
          <button type="button" className="quiet" onClick={() => journal.takeBack(seen)}>Take it back</button>
        </div>
      )}
      <ol className="path" aria-label="Its place on the tree">{path.map(([name, n], depth) => <li key={depth} style={{ paddingLeft: `${depth * 0.9}rem` }}>{name}{n !== null && <small> {n} here</small>}</li>)}</ol>
      <p>{[ABUNDANCE[s.abundance], CONSERVATION[s.conservation]].filter(Boolean).join(" ")}</p>
      <svg className="card-map" viewBox="0 0 320 200" role="group" aria-label="Parks that have it on their list">
        <path d={land} />
        {parks.filter((park) => !has.has(park.id)).map((park) => <circle key={park.id} className="elsewhere" r="2" cx={park.x} cy={park.y} />)}
        {parks.filter((park) => has.has(park.id) && park.id !== here).map((park) => (
          <g key={park.id} role="button" tabIndex={0} aria-label={`Follow it to ${shortName(park.name)}`} onClick={() => onFollow(park.id)}
            onPointerEnter={() => setNear(park.name)} onPointerLeave={() => setNear(null)} onFocus={() => setNear(park.name)} onBlur={() => setNear(null)}
            onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onFollow(park.id); } }}>
            <circle className="has" r="5" cx={park.x} cy={park.y} /><circle className="hit" r="11" cx={park.x} cy={park.y} />
          </g>
        ))}
        {parks.filter((park) => park.id === here).map((park) => <circle key={park.id} className="here" r="6.5" cx={park.x} cy={park.y} />)}
      </svg>
      <p className="soft card-parks">{near ? shortName(near) : has.size > 1 ? `${has.size} parks have it on their list. Pick a dot to follow it there.` : "No other park has it on its list."}</p>
    </section>
  );
}

const DECK = 6;
const DEAL_ORDER = ["mammals", "birds", "plants", "reptiles", "insects", "fish", "small", "fungi"];

/** Deals pictures of things a child has a fair chance of seeing, a few from each branch. */
function deal(tree: Tree, found: Map<string, unknown>) {
  const pictured = tree.leaves.filter(({ species: s }) => s.picture && s.common && !found.has(s.id));
  const likely = pictured.filter(({ species: s }) => s.abundance === "common" || s.abundance === "abundant");
  const enough = likely.length >= DECK;
  const pool = d3.group(enough ? likely : pictured.filter(({ species: s }) => s.abundance !== "rare"), (leaf) => leaf.group.id as string);
  // The most widespread kinds are the ones people know best.
  const piles = DEAL_ORDER.map((id) => d3.shuffle(d3.sort(pool.get(id) ?? [], (leaf) => -leaf.species.parks.length).slice(0, 40)));
  const cards: Leaf[] = [];
  while (cards.length < DECK && piles.some((pile) => pile.length)) for (const pile of piles) if (pile.length && cards.length < DECK) cards.push(pile.pop()!);
  return { cards, enough };
}

function Deck({ tree, found, onOpen, onSaw }: { tree: Tree; found: Map<string, unknown>; onOpen: (leaf: Leaf) => void; onSaw: (leaf: Leaf) => void }) {
  const [{ cards, enough }, setDeck] = useState(() => deal(tree, found));
  if (!cards.length) return null;
  return (
    <section className="spot-these" aria-labelledby="spot-title">
      <div className="heading"><h2 id="spot-title">Look for these</h2><button type="button" className="quiet" onClick={() => setDeck(deal(tree, found))}>Show me others</button></div>
      <p className="lead">{enough ? "All of these are common here." : "All of these are on this park's list."} Watch from far away, and leave plants and animals where they are.</p>
      <ul className="deck">
        {cards.map((leaf, i) => {
          const got = found.has(leaf.species.id);
          return (
            <li key={leaf.key} className={`rise ${got ? "got" : ""}`} style={{ ...tint(leaf.group.color), "--i": i } as CSSProperties}>
              <button type="button" className="open" onClick={() => onOpen(leaf)}><Photo leaf={leaf} /><strong className="words">{titleOf(leaf.species)}</strong></button>
              <button type="button" className="sun" disabled={got} aria-label={got ? `${titleOf(leaf.species)}, found` : `I saw it: ${titleOf(leaf.species)}`} onClick={() => onSaw(leaf)}>{got ? <><Tick />Found</> : "I saw it!"}</button>
              <Credit picture={leaf.species.picture!} />
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function WholeList({ tree }: { tree: Tree }) {
  const [open, setOpen] = useState(false);
  return (
    <details onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>See the whole list</summary>
      {open && (
        <div className="table" tabIndex={0} role="region" aria-label="Every species on this park's list"><table>
          <thead><tr><th>Name</th><th>Scientific name</th><th>Family</th><th>How common here</th><th>Parks</th></tr></thead>
          <tbody>{tree.leaves.map(({ key, species: s }) => <tr key={key}><td>{s.common}</td><td lang="la">{s.scientific}</td><td>{s.family}</td><td>{s.abundance === "unknown" ? "Not recorded" : s.abundance}</td><td>{s.parks.length}</td></tr>)}</tbody>
        </table></div>
      )}
    </details>
  );
}

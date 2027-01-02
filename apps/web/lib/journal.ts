"use client";

import type { BadgeProgress, Find, JournalRecord } from "@parks/core/journal";
import {
  addProvenVisit, addSighting, addStamp, addVisit, badgeProgress, parkMarks, readJournal, removeMember, removeVisit, takeBack, toggleWish,
} from "@parks/core/journal";
import { addPhotos, daysInParks, type LoosePhoto, type ParkDay, photoStamps, type Stop, stopsOf, type Suggestion, togglePresence } from "@parks/core/album";
import { addChanges, type Change, changesBetween, dropSent, joinJournals, sameRecords, withUnsent } from "@parks/core/sync";
import { useSyncExternalStore } from "react";

import { ask } from "./account";
import { today } from "./format";
import { kindOf, NEEDS_PROTECTION, titleOf } from "./life-names";
import { newId } from "./new-id";
import { say } from "./speak";
import { speciesIn } from "./species";

/**
 * A device has two places for a journal. Its own is used until an adult signs
 * in. The other is this device's copy of the family's, with the changes that
 * still have to be sent, so the site works in a park with no signal.
 */
const OWN = "park-journal";
const FAMILY = "park-family-journal";
/** The days the family took photos in a park, so the map knows at once, and with no signal. */
const DAYS = "park-photo-days";
/** Whether this site has a helper, so its button is there from the start. */
const HELPER = "park-helper";
const LOOKER = "park-looker";
export type Member = Extract<JournalRecord, { type: "member" }>;
export type Sighting = Extract<JournalRecord, { type: "sighting" }>;
export type Stamp = Extract<JournalRecord, { type: "stamp" }>;
export type Visit = Extract<JournalRecord, { type: "visit" }>;

type State = {
  records: JournalRecord[];
  memberId: string | null;
  badges: BadgeProgress[];
  /** Badges to celebrate, one after another. */
  awards: BadgeProgress[];
  /** The profile being edited, "new" for a new one. */
  editing: Member | "new" | null;
  note: string;
  /** Whether this device shows the family's journal, or its own. */
  shared: boolean;
  /** Changes the family's journal does not have yet. */
  unsent: Change[];
  /** What the server last said: no accounts on this site, signed out, or signed in. */
  account: "unknown" | "off" | "out" | "in";
  /** Whether this site has a helper to ask. Only a signed-in family gets answers. */
  helper: boolean;
  /** Whether this site can name what is in a photo. */
  looker: boolean;
  /** The server gave no answer the last time it was asked. */
  silent: boolean;
  /** From the album: where the family took photos, and when. */
  photoDays: ParkDay[];
  /** Whether the sign-in window is open. */
  signing: boolean;
};

const EMPTY: State = { records: [], memberId: null, badges: badgeProgress([]), awards: [], editing: null, note: "", shared: false, unsent: [], account: "unknown", helper: false, looker: false, silent: false, photoDays: [], signing: false };
let state = EMPTY;
let waiting: (() => void) | null = null;
const listeners = new Set<() => void>();

function set(change: Partial<State>) {
  state = { ...state, ...change };
  for (const listener of listeners) listener();
}

export const countFinds = (records: JournalRecord[]) => records.filter((record) => record.type === "sighting").length;
const members = (records: JournalRecord[]) => records.filter((record): record is Member => record.type === "member");
const sightingsOf = (current: State) => current.records.filter((record): record is Sighting => record.type === "sighting" && record.member_ids.includes(current.memberId!));

/** The chosen explorer, if they are still in the journal. */
const present = (records: JournalRecord[], memberId?: string | null) => (members(records).find((member) => member.id === memberId) ?? members(records)[0])?.id ?? null;

function readDays(): ParkDay[] {
  try { return JSON.parse(localStorage.getItem(DAYS) ?? "[]") as ParkDay[]; } catch { return []; }
}

function restore(): Partial<State> {
  try {
    const family = localStorage.getItem(FAMILY);
    const saved = family ?? localStorage.getItem(OWN);
    const shared = family !== null;
    const photoDays = shared ? readDays() : [];
    const helper = localStorage.getItem(HELPER) !== null, looker = localStorage.getItem(LOOKER) !== null;
    if (!saved) return { records: [], memberId: null, shared, helper, looker, unsent: [], photoDays };
    const { records } = readJournal(saved);
    const { member_id, unsent = [] } = JSON.parse(saved) as { member_id?: string; unsent?: Change[] };
    return { records, memberId: present(records, member_id), shared, helper, looker, unsent, photoDays };
  } catch {
    return { note: "The saved journal could not be read. If you have a copy, load it on the badges page." };
  }
}

/** The parks' lists have gaps, most of all for insects. What a park leaves out may be on another's. */
async function elsewhere(speciesId: string) {
  const { greatTree } = await import("./great-tree");
  return (await greatTree()).leaves.find(({ species }) => species?.id === speciesId)?.species;
}

/** Joins sightings to what each park's list says about them, and works out the badges. */
let latest = 0;
async function count(): Promise<BadgeProgress[]> {
  const turn = ++latest;
  const before = new Map(state.badges.map((badge) => [badge.badge_id, badge.level]));
  let badges: BadgeProgress[];
  try {
    const finds = await Promise.all(sightingsOf(state).map(async (sighting): Promise<Find | null> => {
      const species = (await speciesIn(sighting.park_id)).find((entry) => entry.id === sighting.species_id) ?? (sighting.species_id ? await elsewhere(sighting.species_id) : undefined);
      return species ? {
        sighting_id: sighting.id, on: sighting.on, park_id: sighting.park_id, kind: kindOf(species), group: species.group,
        needs_protection: NEEDS_PROTECTION.has(species.conservation),
      } : null;
    }));
    badges = badgeProgress(finds.filter((find) => find !== null));
  } catch {
    if (turn === latest) set({ note: "Some parks did not load, so the badges may be out of date." });
    return [];
  }
  if (turn !== latest) return [];
  set({ badges });
  return badges.filter((badge) => badge.level > before.get(badge.badge_id)!);
}

function store() {
  const { memberId: member_id, records, shared, unsent } = state;
  try {
    localStorage.setItem(shared ? FAMILY : OWN, JSON.stringify(shared ? { member_id, records, unsent } : { member_id, records }));
  } catch {
    set({ note: "This browser would not save your journal. Keep a copy before you close the page." });
  }
}

/** Keeps something a person did, and sends it to the family's journal if this device shares it. */
function save(change: Partial<State>) {
  const changes = state.shared && change.records ? changesBetween(state.records, change.records) : [];
  set({ ...change, unsent: addChanges(state.unsent, changes) });
  store();
  if (changes.length) void sync();
  return count();
}

/** Goes up when this device signs out, so an answer that was already on its way is ignored. */
let departures = 0;

/** Shows the journal kept on this device again, and forgets the copy of the family's. */
function leave(note: string) {
  departures++;
  localStorage.removeItem(FAMILY);
  localStorage.removeItem(DAYS);
  set({ ...restore(), account: "out", awards: [], editing: null, badges: badgeProgress([]), note });
  void count();
}

function signedOut() {
  if (state.shared && !state.unsent.length) leave("This device was signed out of the family journal.");
  else set({ account: "out" });
}

type Reply = { account?: State["account"]; helper?: boolean; looker?: boolean; records?: JournalRecord[]; refused?: string[] };

/** Sends what is waiting, then fetches what other devices sent. Never at the same time, so an old answer cannot undo a new change. */
async function exchange() {
  const before = departures;
  while (state.shared && state.unsent.length) {
    const changes = state.unsent.slice(0, 100);
    const { body } = await ask<Reply>("journal", "POST", { changes });
    if (!body?.account || departures !== before) return;
    if (body.account !== "in") return signedOut();
    set({ unsent: dropSent(state.unsent, changes), account: "in" });
    if (body.refused?.length) set({ note: `${body.refused.length} ${body.refused.length === 1 ? "change" : "changes"} could not be saved to the family journal.` });
    store();
  }
  const { body } = await ask<Reply>("journal", "GET");
  if (departures !== before) return;
  if (body?.account) {
    const helper = body.helper === true, looker = body.looker === true;
    if (helper !== state.helper || looker !== state.looker) set({ helper, looker });
    try { for (const [key, there] of [[HELPER, helper], [LOOKER, looker]] as const) if (there) localStorage.setItem(key, "yes"); else localStorage.removeItem(key); } catch { /* The button comes a moment later next time. */ }
  }
  if (state.silent !== !body?.account) set({ silent: !body?.account });
  if (!body?.account) return;
  if (body.account !== "in" || !body.records) return body.account === "out" ? signedOut() : set({ account: body.account });
  // Signed in from another tab, or the browser lost its copy.
  const starting = !state.shared;
  const records = withUnsent(body.records, state.unsent, starting ? [] : state.records);
  set({ account: "in", shared: true });
  if (!starting && sameRecords(records, state.records)) return;
  set({ records, memberId: present(records, state.memberId), ...(starting && { badges: badgeProgress([]) }) });
  store();
  void count();
}

let syncing: Promise<void> | null = null;
let again = false;
function sync(): Promise<void> {
  if (syncing) { again = true; return syncing; }
  syncing = (async () => {
    do { again = false; await exchange(); } while (again);
  })().finally(() => { syncing = null; });
  return syncing;
}

/** The journal this device kept before it was signed in, if anyone has used it. */
function own(): JournalRecord[] {
  try {
    const { records } = readJournal(localStorage.getItem(OWN) ?? '{"records":[]}');
    return members(records).length ? records : [];
  } catch {
    return [];
  }
}

/** Runs an action for the current explorer, after asking who is exploring if nobody has said. */
function asPerson(action: (member: Member) => void) {
  const member = members(state.records).find((entry) => entry.id === state.memberId);
  if (member) return action(member);
  waiting = () => asPerson(action);
  set({ editing: "new" });
}

const article = (name: string) => (/[^s]s$/i.test(name) ? name : `${/^[aeiou]/i.test(name) ? "an" : "a"} ${name}`);

export const journal = {
  /** `photo` is the day of a photo of it. Where that photo has its place, it also shows that they were in the park. */
  saw(species: { id: string; common: string | null; scientific: string }, parkId: string, celebrate?: () => void, photo?: { on: string; proven: boolean }) {
    asPerson(async (member) => {
      const on = photo?.on ?? today();
      const before = photo?.proven ? addProvenVisit(state.records, { member_id: member.id, park_id: parkId, on }, newId) : state.records;
      const records = addSighting(before, { member_id: member.id, park_id: parkId, species_id: species.id, label: titleOf(species), on }, newId);
      const counted = save({ records });
      celebrate?.();
      const earned = await counted;
      if (earned.length) setTimeout(() => set({ awards: earned }), celebrate ? 750 : 0);
      else if (member.read_aloud) say(`You found ${article(titleOf(species))}!`);
    });
  },
  /** Stamps the passport, and says when that is done, which is later if it has to ask who is exploring. */
  stamp(place: { place_id: string; name: string }, parkId: string, done?: () => void) {
    asPerson((member) => {
      void save({ records: addStamp(state.records, { member_id: member.id, park_id: parkId, place_id: place.place_id, label: place.name, on: today() }, newId) });
      done?.();
    });
  },
  takeBack(entry: Sighting | Stamp) { void save({ records: takeBack(state.records, entry.id) }); },
  changeDay(entry: Sighting | Stamp, on: string) {
    if (!on || on > today()) return;
    const left = takeBack(state.records, entry.id);
    const again = { member_id: state.memberId!, park_id: entry.park_id, label: entry.label, on };
    if (entry.type === "stamp") void save({ records: addStamp(left, { ...again, place_id: entry.place_id }, newId) });
    else if (entry.species_id) void save({ records: addSighting(left, { ...again, species_id: entry.species_id }, newId) });
  },
  visited(parkId: string, on: string) {
    asPerson((member) => { if (on && on <= today()) void save({ records: addVisit(state.records, { member_id: member.id, park_id: parkId, on }, newId) }); });
  },
  forgetVisit(visit: Visit) { void save({ records: removeVisit(state.records, visit.id, state.memberId!) }); },
  wish(parkId: string) { asPerson((member) => void save({ records: toggleWish(state.records, { member_id: member.id, park_id: parkId }, newId) })); },

  /** Puts photos in the album, and says which visit they are on. */
  addPhotos(from: Pick<Suggestion, "park_id" | "visit">, photos: LoosePhoto[], member_ids: string[]): string {
    const { records, visitId } = addPhotos(state.records, { ...from, photos, member_ids }, newId);
    void save({ records });
    return visitId;
  },
  /** The album has a new list of photos. A park with photos is a park the family has been to. */
  tookPhotos(photos: LoosePhoto[]) {
    const photoDays = daysInParks(photos);
    const kept = JSON.stringify(photoDays);
    if (!state.shared || kept === JSON.stringify(state.photoDays)) return;
    set({ photoDays });
    try { localStorage.setItem(DAYS, kept); } catch { /* It is fetched again next time. */ }
  },
  takeOut(photoIds: string[]) {
    const out = new Set(photoIds);
    void save({ records: state.records.filter((record) => record.type !== "photo" || !out.has(record.id)) });
  },
  togglePresence(visitId: string, memberId: string) { void save({ records: togglePresence(state.records, visitId, memberId) }); },

  choose(memberId: string) { void save({ memberId, awards: [] }); },
  edit(editing: State["editing"]) { if (!editing) waiting = null; set({ editing }); },
  keep(member: Omit<Member, "type" | "login_id">) {
    const record: Member = { type: "member", login_id: null, ...member };
    const known = state.records.some((entry) => entry.id === member.id);
    const records = known ? state.records.map((entry) => (entry.id === member.id ? record : entry)) : [...state.records, record];
    const next = waiting;
    waiting = null;
    if (!known) set({ badges: badgeProgress([]) });
    void save({ records, memberId: member.id, editing: null });
    next?.();
  },
  remove(memberId: string) {
    const records = removeMember(state.records, memberId);
    void save({ records, memberId: members(records)[0]?.id ?? null, editing: null });
  },
  nextAward() { set({ awards: state.awards.slice(1) }); },

  copy: () => JSON.stringify({ member_id: state.memberId, records: state.records }, null, 1),
  async load(text: string) {
    try {
      const copy = readJournal(text);
      const records = joinJournals(state.records, copy.records);
      const finds = countFinds(records) - countFinds(state.records);
      await save({ records, memberId: present(records, state.memberId) });
      set({ note: `Loaded ${finds} new find${finds === 1 ? "" : "s"}.${copy.skipped ? ` ${copy.skipped} entries could not be read.` : ""}` });
    } catch {
      set({ note: "That file is not a copy of a park journal." });
    }
  },
  say(note: string) { set({ note }); },

  get account() { return state.account; },
  showAccount(signing: boolean) { set({ signing }); },
  /** After an adult signs in on this device. False if the family's journal could not be fetched. */
  async join() {
    await sync();
    return state.shared && state.account === "in";
  },
  own,
  waiting: () => state.unsent.length,
  /** Moves what this device kept before into the family's journal. */
  bring() {
    const records = joinJournals(state.records, own());
    void save({ records, memberId: present(records, state.memberId) });
    localStorage.removeItem(OWN);
  },
  sync,
  leave: () => leave("This device is signed out."),
};

// Last, because it uses everything above.
if (typeof window !== "undefined") {
  state = { ...EMPTY, ...restore() };
  void count();
  // Another tab may have saved something.
  addEventListener("storage", (event) => { 
    if (event.key !== OWN && event.key !== FAMILY && event.key !== DAYS) return;
    if (event.key === FAMILY && event.newValue === null) departures++;
    set(restore());
    void count();
  });
  const refresh = () => { if (document.visibilityState === "visible" && state.account !== "off") void sync(); };
  refresh();
  document.addEventListener("visibilitychange", refresh);
  addEventListener("online", refresh);
  setInterval(() => { if (state.shared) refresh(); }, 2 * 60_000);
}

const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

/** Worked out again only when something it is made from has changed. */
let places: { from: State; stops: Stop[]; trail: Stop[]; marks: ReturnType<typeof parkMarks>; photoStamps: ReturnType<typeof photoStamps> } | undefined;
function placesOf(current: State) {
  const { records, photoDays, memberId } = current;
  if (places && places.from.records === records && places.from.photoDays === photoDays && places.from.memberId === memberId) return places;
  const stops = stopsOf(records, photoDays, memberId);
  return (places = { from: current, stops, trail: stopsOf(records, photoDays, null), marks: parkMarks(records, memberId, stops), photoStamps: photoStamps(records, photoDays, memberId) });
}

export function useJournal() {
  const current = useSyncExternalStore(subscribe, () => state, () => EMPTY);
  const { stops, trail, marks, photoStamps } = placesOf(current);
  const all = members(current.records);
  return {
    ...current, members: all,
    person: all.find((member) => member.id === current.memberId) ?? null,
    sightings: sightingsOf(current),
    stamps: current.records.filter((record): record is Stamp => record.type === "stamp" && record.member_ids.includes(current.memberId!)),
    visits: current.records.filter((record): record is Visit => record.type === "visit" && record.member_ids.includes(current.memberId!)),
    /** Where the current explorer has been, from the first time to the last. `trail` is where anyone in the family has. */
    stops, trail, marks,
    /** One for each park with photos. */
    photoStamps,
  };
}

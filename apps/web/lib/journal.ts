"use client";

import type { BadgeProgress, Find, JournalRecord } from "@parks/core/journal";
import {
  addSighting, addVisit, badgeProgress, parkMarks, readJournal, removeMember, removeSighting, removeVisit, toggleWish,
} from "@parks/core/journal";
import { useSyncExternalStore } from "react";

import { today } from "./format";
import { kindOf, NEEDS_PROTECTION, titleOf } from "./life-names";
import { say } from "./speak";
import { speciesIn } from "./species";

/** The family's journal. Until there are logins, it is kept only in this browser. */
const STORE = "park-journal";
export type Member = Extract<JournalRecord, { type: "member" }>;
export type Sighting = Extract<JournalRecord, { type: "sighting" }>;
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
};

const EMPTY: State = { records: [], memberId: null, badges: badgeProgress([]), awards: [], editing: null, note: "" };
let state = EMPTY;
let waiting: (() => void) | null = null;
const listeners = new Set<() => void>();

function set(change: Partial<State>) {
  state = { ...state, ...change };
  for (const listener of listeners) listener();
}

const members = (records: JournalRecord[]) => records.filter((record): record is Member => record.type === "member");
const sightingsOf = (current: State) => current.records.filter((record): record is Sighting => record.type === "sighting" && record.member_ids.includes(current.memberId!));

function restore(): Partial<State> {
  try {
    const saved = localStorage.getItem(STORE);
    if (!saved) return { records: [], memberId: null };
    const { records } = readJournal(saved);
    const memberId = (JSON.parse(saved) as { member_id?: string }).member_id;
    return { records, memberId: members(records).find((member) => member.id === memberId)?.id ?? members(records)[0]?.id ?? null };
  } catch {
    return { note: "The saved journal could not be read. If you have a copy, load it on the badges page." };
  }
}

/** Joins sightings to what each park's list says about them, and works out the badges. */
let latest = 0;
async function count(): Promise<BadgeProgress[]> {
  const turn = ++latest;
  const before = new Map(state.badges.map((badge) => [badge.badge_id, badge.level]));
  let badges: BadgeProgress[];
  try {
    const finds = await Promise.all(sightingsOf(state).map(async (sighting): Promise<Find | null> => {
      const species = (await speciesIn(sighting.park_id)).find((entry) => entry.id === sighting.species_id);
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

function save(change: Partial<State>) {
  set(change);
  try {
    localStorage.setItem(STORE, JSON.stringify({ member_id: state.memberId, records: state.records }));
  } catch {
    set({ note: "This browser would not save your journal. Keep a copy before you close the page." });
  }
  return count();
}
const newId = () => crypto.randomUUID();

/** Runs an action for the current explorer, after asking who is exploring if nobody has said. */
function asPerson(action: (member: Member) => void) {
  const member = members(state.records).find((entry) => entry.id === state.memberId);
  if (member) return action(member);
  waiting = () => asPerson(action);
  set({ editing: "new" });
}

const article = (name: string) => (/[^s]s$/i.test(name) ? name : `${/^[aeiou]/i.test(name) ? "an" : "a"} ${name}`);

export const journal = {
  saw(species: { id: string; common: string | null; scientific: string }, parkId: string, celebrate?: () => void) {
    asPerson(async (member) => {
      const records = addSighting(state.records, { member_id: member.id, park_id: parkId, species_id: species.id, label: titleOf(species), on: today() }, newId);
      const counted = save({ records });
      celebrate?.();
      const earned = await counted;
      if (earned.length) setTimeout(() => set({ awards: earned }), celebrate ? 750 : 0);
      else if (member.read_aloud) say(`You found ${article(titleOf(species))}!`);
    });
  },
  takeBack(sighting: Sighting) { void save({ records: removeSighting(state.records, sighting.id) }); },
  changeDay(sighting: Sighting, on: string) {
    if (!on || on > today() || !sighting.species_id) return;
    const { park_id, species_id, label } = sighting;
    void save({ records: addSighting(removeSighting(state.records, sighting.id), { member_id: state.memberId!, park_id, species_id, label, on }, newId) });
  },
  visited(parkId: string, on: string) {
    asPerson((member) => { if (on && on <= today()) void save({ records: addVisit(state.records, { member_id: member.id, park_id: parkId, on }, newId) }); });
  },
  forgetVisit(visit: Visit) { void save({ records: removeVisit(state.records, visit.id, state.memberId!) }); },
  wish(parkId: string) { asPerson((member) => void save({ records: toggleWish(state.records, { member_id: member.id, park_id: parkId }, newId) })); },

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
      const known = new Set(state.records.map((record) => record.id));
      const added = copy.records.filter((record) => !known.has(record.id));
      const records = [...state.records, ...added];
      await save({ records, memberId: state.memberId ?? members(records)[0]?.id ?? null });
      const finds = added.filter((record) => record.type === "sighting").length;
      set({ note: `Loaded ${finds} new find${finds === 1 ? "" : "s"}.${copy.skipped ? ` ${copy.skipped} entries could not be read.` : ""}` });
    } catch {
      set({ note: "That file is not a copy of a park journal." });
    }
  },
  say(note: string) { set({ note }); },
};

// Last, because it uses everything above.
if (typeof window !== "undefined") {
  state = { ...EMPTY, ...restore() };
  void count();
  // Another tab may have saved something.
  addEventListener("storage", (event) => { if (event.key === STORE) { set(restore()); void count(); } });
}

const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

export function useJournal() {
  const current = useSyncExternalStore(subscribe, () => state, () => EMPTY);
  const all = members(current.records);
  return {
    ...current, members: all,
    person: all.find((member) => member.id === current.memberId) ?? null,
    sightings: sightingsOf(current),
    visits: current.records.filter((record): record is Visit => record.type === "visit" && record.member_ids.includes(current.memberId!)),
    marks: parkMarks(current.records, current.memberId),
  };
}

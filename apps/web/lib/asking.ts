import { useSyncExternalStore } from "react";

import { ask } from "./account";
import { chosenPark } from "./chosen";
import { today } from "./format";
import { type HelperAnswer, MOST_BEFORE } from "./helper-answer";
import { journal } from "./journal";
import { titleOf } from "./life-names";
import type { Looked } from "./photo-answer";
import { photoFacts } from "./photo-facts";
import { shrink } from "./shrink";
import { parkOf } from "./where";

/** A photo the family wants a name for. It stays on this device; a small copy without its place is sent. */
export type Shot = {
  /** Where this page finds it. */
  url: string;
  park: string | null;
  /** Whether the photo itself says it was taken in that park. */
  proven: boolean;
  on: string | null;
  /** Taken outside every park. */
  away: boolean;
  /** The model has been asleep and is starting. */
  waking: boolean;
  /** The model is sure, or someone chose, so there is one name. */
  settled: boolean;
};

/** One conversation for the whole site: asked in the header or on the camp page, it is the same one. */
type State = {
  /** Whether its panel is open. */
  open: boolean;
  busy: boolean;
  problem: string;
  /** The last question. */
  question: string;
  /** The last answer, and what was asked to get it. */
  asked: string;
  answer: HelperAnswer | null;
  /** The row of the answer that is pointed at. */
  near: string | null;
  before: { question: string; say: string }[];
  /** The photo that the answer is about. */
  photo: Shot | null;
  /** An answer that is only about camping. The camp page shows it on its map. */
  camping: { asked: string; answer: HelperAnswer } | null;
};
const EMPTY: State = { open: false, busy: false, problem: "", question: "", asked: "", answer: null, near: null, before: [], photo: null, camping: null };
let state = EMPTY;
/** Asked while signed out. It is sent as soon as the family is signed in. */
let waiting: { question: string; month: number | null } | { file: File } | null = null;
/** Goes up when the conversation is let go, so an answer that was on its way is ignored. */
let turn = 0;
const listeners = new Set<() => void>();
function set(change: Partial<State>) { state = { ...state, ...change }; for (const listener of listeners) listener(); }

const listen = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export const useAsking = () => useSyncExternalStore(listen, () => state, () => EMPTY);

/**
 * The parks an answer is about, for the page to light up: those of the row that
 * is pointed at, or else those of what the answer shows first.
 */
export function parksIn({ species, parks, things, picks }: HelperAnswer, near: string | null): string[] {
  const kind = species.find(({ id }) => id === near);
  if (kind) return kind.parks;
  const one = parks.find(({ id }) => id === near)?.id ?? things.find(({ id }) => id === near)?.park ?? picks.find(({ camp, site }) => (site?.id ?? camp) === near)?.park;
  if (one) return [one];
  return (species.find(({ picture }) => picture) ?? species[0])?.parks ?? (parks.length ? parks.map(({ id }) => id) : [...things, ...picks].map(({ park }) => park));
}
let told: { answer: HelperAnswer; near: string | null; park: string | null; parks: ReadonlySet<string> | null } | undefined;
function toldNow(): ReadonlySet<string> | null {
  const { open, busy, answer, near, photo } = state;
  if (!open || busy || !answer) return null;
  // A photo was taken in one park.
  const park = photo?.park ?? null;
  if (told?.answer !== answer || told.near !== near || told.park !== park) { const parks = new Set(park ? [park] : parksIn(answer, near)); told = { answer, near, park, parks: parks.size ? parks : null }; }
  return told.parks;
}
/** Null while there is nothing to light up. */
export const useTold = () => useSyncExternalStore(listen, toldNow, () => null);

/** So "what does it eat?" has a meaning. Claude gets the name, and never the photo. */
const named = (species: HelperAnswer["species"][number]) => [{ question: "What is in our photo?", say: `${titleOf(species)}.` }];
const onlyCamping = ({ picks, species, parks, things }: HelperAnswer) => picks.length > 0 && !species.length && !parks.length && !things.length;

/** The photo of the last answer is let go, or the browser would keep them all. */
function letGo(photo: Shot | null) { if (photo) setTimeout(() => URL.revokeObjectURL(photo.url), 2000); }
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
/** A model that was asleep takes about a minute to start, and until then turns calls away at once. So this goes by the clock. */
const WAKES_WITHIN = 150_000;

export const asking = {
  open() { set({ open: true }); },
  /** The conversation is still there when it opens again. */
  close() { if (state.open) set({ open: false }); },
  point(near: string | null) { if (near !== state.near) set({ near }); },
  forget() { turn++; letGo(state.photo); set({ busy: false, problem: "", question: "", asked: "", answer: null, near: null, before: [], photo: null, camping: null }); },
  /** The camp page lets go of its answer. */
  leaveCamping() { if (state.camping) set({ camping: null }); },
  async send(question: string, month: number | null = null) {
    if (state.busy) return;
    // Known to be signed out: the sign-in opens at the tap itself, so a phone brings its keyboard.
    if (journal.account === "out") {
      waiting = { question, month };
      set({ question, problem: "" });
      return journal.showAccount(true);
    }
    const own = ++turn;
    letGo(state.photo);
    set({ busy: true, problem: "", question, photo: null });
    const { status, body } = await ask<{ account?: string; answer?: HelperAnswer | null }>("ask", "POST", { question, month, park: chosenPark(), before: state.before }, 30);
    if (own !== turn) return;
    if (body?.account === "out") {
      waiting = { question, month };
      set({ busy: false });
      return journal.showAccount(true);
    }
    const answer = body?.answer;
    if (!answer) return set({ busy: false, problem: status === 429 ? "No more questions today." : answer === null ? "Try asking another way." : "That did not work. Try again." });
    const before = [...state.before, { question, say: answer.say }].slice(-MOST_BEFORE);
    if (onlyCamping(answer)) set({ busy: false, asked: "", answer: null, near: null, before, camping: { asked: question, answer }, open: false });
    else set({ busy: false, asked: question, answer, near: null, before, open: true });
  },
  /** The camera is tapped. Signed out, that opens the sign-in. Otherwise the model starts while the family is still choosing a photo. */
  mayLook(): boolean {
    if (journal.account === "out") { journal.showAccount(true); return false; }
    void fetch("/api/look/wake", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).catch(() => {});
    return true;
  },
  /** Names what is in a photo. */
  async look(file: File) {
    if (state.busy) return;
    const own = ++turn;
    letGo(state.photo);
    const photo: Shot = { url: URL.createObjectURL(file), park: null, proven: false, on: null, away: false, waking: false, settled: false };
    set({ open: true, busy: true, problem: "", question: "", asked: "", answer: null, near: null, photo });
    const [facts, copy] = await Promise.all([file.arrayBuffer().then(photoFacts, () => ({ place: null, on: null })), shrink(file)]);
    const found = facts.place ? await parkOf(facts.place) : undefined;
    const taken: Shot = { ...photo, park: found === undefined ? chosenPark() : found, proven: Boolean(found), away: found === null, on: facts.on && facts.on <= today() ? facts.on : null };
    const fail = (problem: string) => { if (own === turn) { letGo(taken); set({ busy: false, problem, photo: null }); } };
    if (!copy) return fail("This photo could not be opened.");
    const start = Date.now();
    for (let again = false; Date.now() - start < WAKES_WITHIN; again = true) {
      if (again) await pause(4000);
      if (own !== turn) return;
      const { status, body } = await ask<{ account?: string; waking?: true; looked?: Looked | null }>("look", "POST", { photo: copy, park: taken.park, ...(again && { again }) }, 30);
      if (own !== turn) return;
      if (body?.account === "out") { waiting = { file }; fail(""); return journal.showAccount(true); }
      if (body?.waking) { set({ photo: { ...taken, waking: true } }); continue; }
      if (status === 429) return fail("No more photos today.");
      if (body?.looked === undefined) return fail("That did not work. Try again.");
      if (!body.looked) return fail("This photo could not be read.");
      const { sure, species } = body.looked;
      return set({
        open: true, busy: false, near: species[0]!.id, photo: { ...taken, settled: sure }, before: sure ? named(species[0]!) : [],
        answer: { say: sure ? titleOf(species[0]!) : "Which one is it?", month: null, needs: [], picks: [], species, parks: [], things: [] },
      });
    }
    fail("That did not work. Try again.");
  },
  /** Someone says which one it is. Without one, they are all shown again. */
  settle(id: string | null) {
    const { answer, photo } = state;
    const species = answer?.species.find((entry) => entry.id === id);
    if (!answer || !photo) return;
    set({ near: species?.id ?? state.near, photo: { ...photo, settled: Boolean(species) }, before: species ? named(species) : [], answer: { ...answer, say: species ? titleOf(species) : "Which one is it?" } });
  },
  takenIn(park: string) { if (state.photo) set({ photo: { ...state.photo, park } }); },
  /** Signed in now: the question that was waiting goes out. */
  resume() {
    if (!waiting) return;
    const next = waiting;
    waiting = null;
    journal.showAccount(false);
    if ("file" in next) void asking.look(next.file);
    else void asking.send(next.question, next.month);
  },
  /** The sign-in was closed without signing in. */
  giveUp() { waiting = null; },
};

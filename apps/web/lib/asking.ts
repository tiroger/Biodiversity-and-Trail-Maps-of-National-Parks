import { useSyncExternalStore } from "react";

import { ask } from "./account";
import { chosenPark } from "./chosen";
import { type HelperAnswer, MOST_BEFORE } from "./helper-answer";
import { journal } from "./journal";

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
  /** An answer that is only about camping. The camp page shows it on its map. */
  camping: { asked: string; answer: HelperAnswer } | null;
};
const EMPTY: State = { open: false, busy: false, problem: "", question: "", asked: "", answer: null, near: null, before: [], camping: null };
let state = EMPTY;
/** Asked while signed out. It is sent as soon as the family is signed in. */
let waiting: { question: string; month: number | null } | null = null;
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
let told: { answer: HelperAnswer; near: string | null; parks: ReadonlySet<string> | null } | undefined;
function toldNow(): ReadonlySet<string> | null {
  const { open, busy, answer, near } = state;
  if (!open || busy || !answer) return null;
  if (told?.answer !== answer || told.near !== near) { const parks = new Set(parksIn(answer, near)); told = { answer, near, parks: parks.size ? parks : null }; }
  return told.parks;
}
/** Null while there is nothing to light up. */
export const useTold = () => useSyncExternalStore(listen, toldNow, () => null);

const onlyCamping = ({ picks, species, parks, things }: HelperAnswer) => picks.length > 0 && !species.length && !parks.length && !things.length;

export const asking = {
  open() { set({ open: true }); },
  /** The conversation is still there when it opens again. */
  close() { if (state.open) set({ open: false }); },
  point(near: string | null) { if (near !== state.near) set({ near }); },
  forget() { turn++; set({ busy: false, problem: "", question: "", asked: "", answer: null, near: null, before: [], camping: null }); },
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
    set({ busy: true, problem: "", question });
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
  /** Signed in now: the question that was waiting goes out. */
  resume() {
    if (!waiting) return;
    const { question, month } = waiting;
    waiting = null;
    journal.showAccount(false);
    void asking.send(question, month);
  },
  /** The sign-in was closed without signing in. */
  giveUp() { waiting = null; },
};

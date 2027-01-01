import { useSyncExternalStore } from "react";

import { ask } from "./account";
import { chosenPark } from "./chosen";
import { type HelperAnswer, MOST_BEFORE } from "./helper-answer";
import { journal } from "./journal";

/** One conversation for the whole site: asked in the header or on the camp page, it is the same one. */
type State = {
  /** Whether its window is open. */
  open: boolean;
  busy: boolean;
  problem: string;
  /** The last question, and its answer once that is there. */
  question: string;
  answer: HelperAnswer | null;
  before: { question: string; say: string }[];
  /** An answer that is only about camping. The camp page shows it on its map. */
  camping: { asked: string; answer: HelperAnswer } | null;
};
const EMPTY: State = { open: false, busy: false, problem: "", question: "", answer: null, before: [], camping: null };
let state = EMPTY;
/** Asked while signed out. It is sent as soon as the family is signed in. */
let waiting: { question: string; month: number | null } | null = null;
/** Goes up when the conversation is let go, so an answer that was on its way is ignored. */
let turn = 0;
const listeners = new Set<() => void>();
function set(change: Partial<State>) { state = { ...state, ...change }; for (const listener of listeners) listener(); }

export const useAsking = () => useSyncExternalStore((listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; }, () => state, () => EMPTY);

const onlyCamping = ({ picks, species, parks, things }: HelperAnswer) => picks.length > 0 && !species.length && !parks.length && !things.length;

export const asking = {
  open() { set({ open: true }); },
  /** Closes the window. The conversation is still there when it opens again. */
  close() { set({ open: false }); },
  forget() { turn++; set({ busy: false, problem: "", question: "", answer: null, before: [], camping: null }); },
  /** The camp page lets go of its answer. */
  leaveCamping() { if (state.camping) set({ camping: null }); },
  async send(question: string, month: number | null = null) {
    if (state.busy) return;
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
    if (onlyCamping(answer)) set({ busy: false, answer: null, before, camping: { asked: question, answer }, open: false });
    else set({ busy: false, answer, before, open: true });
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

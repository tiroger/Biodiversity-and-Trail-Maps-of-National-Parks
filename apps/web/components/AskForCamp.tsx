"use client";

import { type FormEvent, useState } from "react";

import { ask } from "@/lib/account";
import { type HelperAnswer, LONGEST_QUESTION } from "@/lib/helper-answer";
import { useJournal } from "@/lib/journal";

type Props = { park: string | null; month: number | null; /** The question that is being answered on the page. */ last?: string; onAnswer: (question: string, answer: HelperAnswer) => void };

/** Asks the camp helper in the family's own words. Only where it is switched on, and only for a signed-in adult's device. */
export function AskForCamp({ park, month, last = "", onAnswer }: Props) {
  const { account, helper, shared } = useJournal();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  if (!helper || !shared || account === "out") return null;

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const question = String(new FormData(event.currentTarget).get("question")).trim();
    if (busy || question.length < 2) return;
    setBusy(true);
    setProblem("");
    const { status, body } = await ask<{ answer?: HelperAnswer | null }>("camp-helper", "POST", { question, park, month }, 30);
    setBusy(false);
    if (body?.answer) return onAnswer(question, body.answer);
    setProblem(status === 429 ? "No more questions today." : body?.answer === null ? "Try asking another way." : "That did not work. Try again.");
  }
  return (
    <form className="camp-ask" onSubmit={send} aria-busy={busy}>
      <input name="question" type="text" aria-label="What are you looking for?" placeholder="A shady tent site in August" defaultValue={last} maxLength={LONGEST_QUESTION} autoComplete="off" enterKeyHint="search" readOnly={busy} required />
      <button type="submit" className="button" aria-label={busy ? "Looking" : undefined}>
        <span>Ask</span>
        <svg viewBox="0 0 40 48" aria-hidden="true"><path className="flame" d="M20 1C23 11 35 17 35 31A15 15 0 0 1 5 31C5 23 10 21 12 13 16 16 18 11 20 1Z" /><path className="heart" d="M20 20C22 26 28 28 28 36A8 8 0 0 1 12 36C12 31 17 29 20 20Z" /></svg>
      </button>
      <p role="status">{problem}</p>
    </form>
  );
}

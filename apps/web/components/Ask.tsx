"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { type FormEvent, type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";

import { asking, useAsking } from "@/lib/asking";
import { chosenPark, lookFor } from "@/lib/chosen";
import { duration, parkPhoto, photoCredit, shortName, stateNames } from "@/lib/format";
import { type HelperAnswer, LONGEST_QUESTION } from "@/lib/helper-answer";
import { useJournal } from "@/lib/journal";
import { afterLeaving } from "@/lib/leaving";
import { groupOf, titleOf } from "@/lib/life-names";
import { hush, say } from "@/lib/speak";
import { siteName } from "@/lib/camping";
import { CloseButton } from "./CloseButton";
import { tint } from "./Icon";
import { SwapPhoto } from "./SwapPhoto";
import { Voice } from "./Voice";

const Flame = () => <svg viewBox="0 0 40 48" aria-hidden="true"><path className="flame" d="M20 1C23 11 35 17 35 31A15 15 0 0 1 5 31C5 23 10 21 12 13 16 16 18 11 20 1Z" /><path className="heart" d="M20 20C22 26 28 28 28 36A8 8 0 0 1 12 36C12 31 17 29 20 20Z" /></svg>;

/** In the header of every page. There only where the site has a helper. */
export function AskButton() {
  const { helper } = useJournal();
  return helper && <button type="button" className="ask-open" aria-haspopup="dialog" onClick={asking.open}><Flame /><span>Ask</span></button>;
}

/** Where a question is typed: in the window, and on the camp page. */
export function AskField({ month = null, hint }: { month?: number | null; hint: string }) {
  const { helper } = useJournal();
  const { busy, problem, question } = useAsking();
  const field = useRef<HTMLInputElement>(null);
  // A question that came from elsewhere, such as an example, is shown here too.
  useLayoutEffect(() => { if (field.current && field.current.value !== question) field.current.value = question; }, [question]);
  if (!helper) return null;
  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = field.current!.value.trim();
    if (text.length < 2) return;
    // The keyboard of a phone would lie over the answer.
    if (matchMedia("(hover: none)").matches) field.current!.blur();
    void asking.send(text, month);
  }
  return (
    <form className="ask" onSubmit={send} aria-busy={busy}>
      <input ref={field} type="text" aria-label="Your question" placeholder={hint} defaultValue={question} maxLength={LONGEST_QUESTION} autoComplete="off" enterKeyHint="send" readOnly={busy} required onFocus={(event) => event.currentTarget.select()} />
      <button type="submit" className="button" aria-label={busy ? "Looking" : undefined}><span>Ask</span><Flame /></button>
      <p role="status">{problem}</p>
    </form>
  );
}

/** Sits in the layout, so every page has the same one. */
export function Ask() {
  const { open, camping } = useAsking();
  const { account, shared, signing, helper } = useJournal();
  const router = useRouter();
  const path = usePathname();
  const signedIn = account === "in" && shared;
  useEffect(() => { if (signedIn && helper) asking.resume(); }, [signedIn, helper]);
  const wasSigning = useRef(signing);
  useEffect(() => { if (wasSigning.current && !signing && !signedIn) asking.giveUp(); wasSigning.current = signing; }, [signing, signedIn]);
  // The camp page shows these better than a list can: on its map.
  useEffect(() => {
    if (!camping || path === "/camp") return;
    const parks = new Set(camping.answer.picks.map(({ park }) => park));
    router.push(parks.size === 1 ? `/camp?park=${[...parks][0]}` : "/camp");
    // Only for a new answer. Leaving the camp page later must not lead back to it.
  }, [camping]); // eslint-disable-line react-hooks/exhaustive-deps
  const [shown, setShown] = useState(open);
  if (open && !shown) setShown(true);
  return shown && <AskDialog open={open} onGone={() => setShown(false)} />;
}

const EXAMPLES = ["Where can we hear a wolf?", "Why do geysers erupt?", "A shady tent site in August"];

function AskDialog({ open, onGone }: { open: boolean; onGone: () => void }) {
  const { answer, busy, question } = useAsking();
  const { person } = useJournal();
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    if (open && !dialog.current!.open) dialog.current!.showModal();
    else if (!open && dialog.current!.open) dialog.current!.close();
  }, [open]);
  // Read aloud when it is new, and not each time the window opens.
  const heard = useRef(answer);
  useEffect(() => {
    if (answer !== heard.current && answer?.say && person?.read_aloud) say(answer.say);
    heard.current = answer;
  }, [answer, person]);
  useEffect(() => hush, []);
  return (
    <dialog id="ask-dialog" ref={dialog} aria-label="Ask about the parks" aria-busy={busy}
      onClose={(event) => { hush(); asking.close(); afterLeaving(event.currentTarget, onGone); }}
      onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
      <div className="ask-room">
        <div aria-live="polite">
          {answer ? <Answer key={`${question} ${answer.say}`} answer={answer} /> : <h2 className="ask-says">What do you want to know?</h2>}
        </div>
        <AskField hint={answer ? "And then?" : EXAMPLES[0]!} />
        {!answer && !busy && <div className="ask-tries">{EXAMPLES.map((example) => <button key={example} type="button" className="quiet" onClick={() => asking.send(example)}>{example}</button>)}</div>}
        {answer && <p className="credit">Claude can be wrong. Check with the park.</p>}
      </div>
      <CloseButton onClose={() => dialog.current!.close()} />
    </dialog>
  );
}

type Row = { key: string; name: string; note: string; href: string; away?: true; look?: string; photo: { url: string; alt: string; credit: string; page?: string } | null; group?: string; sound?: HelperAnswer["species"][number]["sound"] };
/** The park whose tree shows this species: the one on the page, one from the answer, or the first that has it. */
function homeOf(parks: string[], answer: HelperAnswer): string | undefined {
  const near = [chosenPark(), ...answer.parks.map(({ id }) => id)];
  return near.find((id) => id && parks.includes(id)) ?? parks[0];
}
function rowsOf(answer: HelperAnswer): Row[] {
  return [
    ...answer.species.map((entry): Row => ({
      key: entry.id, name: titleOf(entry), note: entry.parks.length === 1 ? "1 park" : `${entry.parks.length} parks`, href: `/life/${homeOf(entry.parks, answer) ?? ""}`, look: entry.id, group: entry.group, sound: entry.sound,
      photo: entry.picture && { url: entry.picture.url, alt: titleOf(entry), credit: entry.picture.credit, page: entry.picture.page },
    })),
    ...answer.parks.map((park): Row => ({ key: park.id, name: shortName(park.name), note: stateNames(park.states), href: `/parks/${park.id}`, photo: park.photo })),
    ...answer.things.map((thing): Row => ({ key: thing.id, name: thing.title, note: duration(...thing.minutes) ?? "", href: thing.url, away: true, photo: null })),
    ...answer.picks.map(({ camp, name, site }): Row => ({ key: site?.id ?? camp, name: site ? siteName(site) : name, note: site ? name : "", href: `/camp?at=${camp}`, photo: null })),
  ];
}

/** What Claude said, one large picture of what it is about, and a row for each thing in it. */
function Answer({ answer }: { answer: HelperAnswer }) {
  const rows = rowsOf(answer);
  const [near, setNear] = useState<string | null>(null);
  const row = rows.find(({ key }) => key === near) ?? rows.find(({ photo }) => photo) ?? rows[0];
  const seen = row?.photo ? row : rows.find(({ photo }) => photo);
  const point = (key: string) => ({ onPointerEnter: () => setNear(key), onFocus: () => setNear(key) });
  const inside = ({ name, note }: Row): ReactNode => <><span>{name}</span><span>{note}</span></>;
  return (
    <div className={`ask-answer reveal ${seen ? "with-photo" : ""}`}>
      {seen && (
        <figure>
          <SwapPhoto src={parkPhoto(seen.photo!.url, 960)} alt={seen.photo!.alt} />
          <figcaption className="credit">{seen.photo!.page ? <a href={seen.photo!.page} target="_blank" rel="noreferrer">{photoCredit(seen.photo!.credit)}</a> : photoCredit(seen.photo!.credit)}</figcaption>
        </figure>
      )}
      <div className="ask-words">
        <h2 className="ask-says" data-long={answer.say.length > 110 || undefined}>{answer.say || "Look at these."}</h2>
        {row?.sound && <div key={row.key} style={tint(groupOf(row.group!).color)}><Voice sound={row.sound} onPlay={() => {}} /></div>}
        {rows.length > 0 && <ul className="camp-rows">{rows.map((entry) => (
          <li key={entry.key} className={entry.key === row?.key && rows.length > 1 && seen ? "on" : undefined}>{entry.away
            ? <a href={entry.href} target="_blank" rel="noreferrer" {...point(entry.key)}>{inside(entry)}</a>
            : <Link href={entry.href} {...point(entry.key)} onClick={() => { if (entry.look) lookFor(entry.look); asking.close(); }}>{inside(entry)}</Link>}</li>
        ))}</ul>}
      </div>
    </div>
  );
}

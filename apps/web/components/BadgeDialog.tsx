"use client";

import type { BadgeProgress } from "@parks/core/journal";
import { useEffect, useRef } from "react";

import { dayName } from "@/lib/format";
import { journal, useJournal } from "@/lib/journal";
import { afterLeaving } from "@/lib/leaving";
import { hush, say } from "@/lib/speak";
import { Badge } from "./Badge";

const lower = (text: string) => text[0]!.toLowerCase() + text.slice(1);

/** Shows one badge. An award blooms, and leads on to the next one that was earned. */
export function BadgeDialog({ badge, award = false, more = false, onClose }: { badge: BadgeProgress; award?: boolean; more?: boolean; onClose: () => void }) {
  const { sightings, person } = useJournal();
  const dialog = useRef<HTMLDialogElement>(null);
  const labels = new Map(sightings.map((sighting) => [sighting.id, sighting.label]));
  const names = [...new Set(badge.evidence_ids.map((id) => labels.get(id)).filter(Boolean))];
  const title = !award ? badge.name : badge.level > 1 ? `${badge.name} grew!` : `You earned ${badge.name}!`;
  const goal = badge.next === null ? "You finished this badge." : `${badge.level ? `To grow it: ${lower(badge.goal)}` : badge.goal}.`;
  const aloud = person?.read_aloud;
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
    if (aloud) say(`${title} ${goal}`);
  }, [title, goal, aloud]);
  return (
    <dialog ref={dialog} id="badge-dialog" className={award ? "award" : undefined} aria-labelledby="badge-name"
      onClose={(event) => { hush(); afterLeaving(event.currentTarget, onClose); }} onClick={(event) => { if (event.target === dialog.current) dialog.current?.close(); }}>
      <Badge key={badge.badge_id} badge={badge} />
      <h2 key={title} id="badge-name" className="rise">{title}</h2>
      <p>{goal}</p>
      {badge.earned_on && <p>Earned on {dayName(badge.earned_on)}.</p>}
      {names.length > 0 && <p className="soft">Found: {names.slice(-8).join(", ")}{names.length > 8 && ` and ${names.length - 8} more`}.</p>}
      <button className="sun" type="button" onClick={() => (more ? onClose() : dialog.current?.close())}>{more ? "Next badge" : award ? "Keep exploring" : "Close"}</button>
    </dialog>
  );
}

/** Sits in the layout, so a badge can be earned on any page. */
export function Awards() {
  const { awards } = useJournal();
  return awards[0] ? <BadgeDialog badge={awards[0]} award more={awards.length > 1} onClose={journal.nextAward} /> : null;
}

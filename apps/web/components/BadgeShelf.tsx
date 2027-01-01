"use client";

import { type BadgeProgress, nextBadge } from "@parks/core/journal";
import { useState } from "react";

import { today } from "@/lib/format";
import { journal, useJournal } from "@/lib/journal";
import { GROUPS } from "@/lib/life-names";
import { Badge } from "./Badge";
import { BadgeDialog } from "./BadgeDialog";
import { tint } from "./Icon";
import { Passport } from "./Passport";
import type { StampPark } from "./Stamp";

const amount = (badge: BadgeProgress) => (badge.next === null ? "Finished" : `${badge.have} of ${badge.next}`);

export function BadgeShelf({ parks }: { parks: StampPark[] }) {
  const { person, badges, sightings, marks, note, shared } = useJournal();
  const [chosen, setChosen] = useState<string | null>(null);
  const next = nextBadge(badges, GROUPS.map((group) => group.id));
  const open = badges.find((badge) => badge.badge_id === chosen);

  function keepCopy() {
    const url = URL.createObjectURL(new Blob([journal.copy()], { type: "application/json" }));
    Object.assign(document.createElement("a"), { href: url, download: `park-journal-${today()}.json` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    journal.say("Copy saved to your downloads. It has nicknames in it, so keep it private.");
  }
  return (
    <div className="shelf">
      <header>
      <h1 className="title">{person ? `${person.nickname}'s badges` : "Badges"}</h1>
      {person ? (
        <p className="lead">{sightings.length} find{sightings.length === 1 ? "" : "s"}, and {marks.been.size} park{marks.been.size === 1 ? "" : "s"} visited. {next && `Try this next: ${next.goal[0]!.toLowerCase()}${next.goal.slice(1)}. ${next.have ? `You have ${next.have} so far.` : ""}`}</p>
      ) : <div className="start"><p className="lead">Tell us who is exploring to start collecting.</p><button type="button" className="sun" onClick={() => journal.edit("new")}>Start exploring</button></div>}
      </header>
      <ul className="badge-list">
        {badges.map((badge) => (
          <li key={badge.badge_id} className={badge.level ? "won" : undefined} style={tint(GROUPS.find((group) => group.id === badge.icon)?.color ?? "#ffd34e")}>
            <button type="button" aria-label={`${badge.name}, ${badge.level ? "earned, " : ""}${amount(badge)}`} onClick={() => setChosen(badge.badge_id)}>
              <Badge badge={badge} /><strong>{badge.name}</strong><span>{amount(badge)}</span>
            </button>
          </li>
        ))}
      </ul>
      <Passport parks={parks} />
      <div className="copies">
        <p>{shared ? "Your journal is shared by the whole family." : "Your journal is kept only in this browser."}</p>
        <button type="button" className="quiet" onClick={keepCopy}>Keep a copy</button>
        <label className="quiet"><input className="visually-hidden" type="file" accept="application/json,.json" onChange={async (event) => {
          const field = event.currentTarget;
          const file = field.files?.[0];
          if (file) await journal.load(await file.text());
          field.value = "";
        }} />Load a copy</label>
        <p role="status">{note}</p>
      </div>
      {open && <BadgeDialog badge={open} onClose={() => setChosen(null)} />}
    </div>
  );
}

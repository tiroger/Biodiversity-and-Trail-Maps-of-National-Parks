"use client";

import { AGE_BAND, type LifeGroup } from "@parks/core/vocab";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { GROUPS } from "@/lib/life-names";
import { useAlbumList } from "@/lib/album";
import { journal, type Member, useJournal } from "@/lib/journal";
import { afterLeaving } from "@/lib/leaving";
import { newId } from "@/lib/new-id";
import { hush, say } from "@/lib/speak";
import { showTyping } from "@/lib/typing";
import { ROW } from "./Arrivals";
import { CloseButton } from "./CloseButton";
import { Face } from "./Icon";

const AGES: Record<(typeof AGE_BAND)[number], string> = { under_5: "Under 5", "5_to_7": "5 to 7", "8_to_10": "8 to 10", "11_to_13": "11 to 13", "14_to_17": "14 to 17", adult: "Grown-up" };

const release = () => {
  const page = document.documentElement;
  delete page.dataset.row;
  page.style.removeProperty("--row-wide");
  page.style.removeProperty("--row-tall");
};

export function Explorers() {
  const { members, person, editing } = useJournal();
  useAlbumList();
  const row = useRef<HTMLDivElement>(null);
  const shown = members.map((member) => `${member.nickname} ${member === person}`).join();
  // Only the size of this row is noted, for the next page that opens. See Arrivals.
  useLayoutEffect(() => {
    if (!shown) return;
    release();
    const box = row.current!.getBoundingClientRect();
    try { localStorage.setItem(ROW, `${innerWidth} ${Math.floor(box.width)} ${Math.round(box.height)}`); } catch { /* The page moves a little, as on a first visit. */ }
  }, [shown]);
  // Nobody is there after all, for example after signing out.
  useEffect(() => {
    if (shown) return;
    const later = setTimeout(() => { release(); try { localStorage.removeItem(ROW); } catch { /* Nothing was kept. */ } }, 100);
    return () => clearTimeout(later);
  }, [shown]);
  return (
    <div ref={row} id="explorers" role="group" aria-label="Who is exploring">
      {members.map((member) => (
        <button key={member.id} type="button" className="who" aria-pressed={member === person} onClick={() => { hush(); journal.choose(member.id); }}>
          <Face picture={member.picture} />{member.nickname}
        </button>
      ))}
      <button type="button" className="quiet" onClick={() => journal.edit("new")}>{members.length ? "Add another" : "Who is exploring?"}</button>
      {person && <button type="button" className="quiet" onClick={() => journal.edit(person)}>Change</button>}
      {editing && <ExplorerDialog key={editing === "new" ? "new" : editing.id} member={editing === "new" ? null : editing} members={members} />}
    </div>
  );
}

function ExplorerDialog({ member, members }: { member: Member | null; members: Member[] }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [aloud, setAloud] = useState(member?.read_aloud ?? false);
  useLayoutEffect(() => showTyping(dialog.current!), []);
  const free = GROUPS.find((group) => !members.some((entry) => entry.picture === group.id)) ?? GROUPS[0]!;
  const check = (field: HTMLInputElement) => {
    const name = field.value.trim().toLowerCase();
    const taken = members.some((entry) => entry !== member && entry.nickname.toLowerCase() === name);
    field.setCustomValidity(!name ? "Type a nickname." : taken ? "Someone already has that nickname." : "");
  };
  return (
    <dialog ref={dialog} tabIndex={-1} aria-labelledby="explorer-title" onClose={(event) => afterLeaving(event.currentTarget, () => journal.edit(null))}>
      <form className="stack" onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        if (aloud && !member?.read_aloud) say("I will read to you.");
        journal.keep({
          id: member?.id ?? newId(), nickname: String(data.get("nickname")).trim(), age_band: data.get("age_band") as Member["age_band"],
          picture: data.get("picture") as LifeGroup, read_aloud: aloud,
        });
      }}>
        <h2 id="explorer-title">{member ? `Change ${member.nickname}` : "Who is exploring?"}</h2>
        <label className="field">Nickname
          <input name="nickname" required maxLength={40} autoComplete="off" defaultValue={member?.nickname} onChange={(event) => check(event.currentTarget)} />
        </label>
        <fieldset>
          <legend>Picture</legend>
          <div id="pictures">
            {GROUPS.map((group) => (
              <label key={group.id} title={group.name}>
                <input type="radio" name="picture" value={group.id} aria-label={group.name} defaultChecked={group.id === (member?.picture ?? free.id)} />
                <Face picture={group.id} />
              </label>
            ))}
          </div>
        </fieldset>
        <label className="field">Age
          <select name="age_band" required defaultValue={member?.age_band ?? ""} onChange={(event) => setAloud(["under_5", "5_to_7"].includes(event.currentTarget.value))}>
            <option value="" disabled>Choose one</option>
            {AGE_BAND.map((band) => <option key={band} value={band}>{AGES[band]}</option>)}
          </select>
        </label>
        <label className="check"><input type="checkbox" checked={aloud} onChange={(event) => setAloud(event.currentTarget.checked)} /> Read everything aloud</label>
        <div className="actions">
          <button className="sun" type="submit">Save</button>
          {member && <button className="quiet" type="button" onClick={() => {
            if (confirm(`Remove ${member.nickname}, with their finds, stamps, visits and wishes? This cannot be undone.`)) journal.remove(member.id);
          }}>Remove</button>}
        </div>
      </form>
      <CloseButton onClose={() => dialog.current?.close()} />{/* Last, so that the first field is the one ready to type in. */}
    </dialog>
  );
}

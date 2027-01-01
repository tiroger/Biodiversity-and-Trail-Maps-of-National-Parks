import type { JournalRecord } from "./journal.ts";

/**
 * Keeping one family journal on several devices. Each device works on its own
 * copy and lists the changes it still has to send, so it works with no signal.
 * When two devices change the same record, the last one to be sent wins.
 *
 * This file also runs in the browser with its types removed, so it imports
 * nothing except types.
 */
export type RecordId = Pick<JournalRecord, "type" | "id">;
export type Change = { save: JournalRecord } | { remove: RecordId };

const keyOf = (record: RecordId) => `${record.type}#${record.id}`;
export const changeKey = (change: Change) => keyOf("save" in change ? change.save : change.remove);
const byKey = (records: JournalRecord[]) => new Map(records.map((record) => [keyOf(record), record]));

/** The same text for two records with the same contents, whatever order their fields are in. */
const contents = (record: JournalRecord) => JSON.stringify(Object.entries(record).toSorted(([a], [b]) => (a < b ? -1 : 1)));
const same = (a: JournalRecord | undefined, b: JournalRecord) => a === b || (a !== undefined && contents(a) === contents(b));

export function sameRecords(a: JournalRecord[], b: JournalRecord[]): boolean {
  const known = byKey(a);
  return a.length === b.length && b.every((record) => same(known.get(keyOf(record)), record));
}

/** What has to be sent to turn one journal into the other. */
export function changesBetween(before: JournalRecord[], after: JournalRecord[]): Change[] {
  const old = byKey(before);
  const kept = byKey(after);
  return [
    ...before.filter((record) => !kept.has(keyOf(record))).map(({ type, id }) => ({ remove: { type, id } })),
    ...after.filter((record) => !same(old.get(keyOf(record)), record)).map((record) => ({ save: record })),
  ];
}

/** Adds changes to a waiting list. Only the newest change to each record is kept. */
export function addChanges(waiting: Change[], changes: Change[]): Change[] {
  const replaced = new Set(changes.map(changeKey));
  return [...waiting.filter((change) => !replaced.has(changeKey(change))), ...changes];
}

/** Drops the changes that have been sent, unless the record changed again meanwhile. */
export function dropSent(waiting: Change[], sent: Change[]): Change[] {
  const done = new Set(sent.map((change) => JSON.stringify(change)));
  return waiting.filter((change) => !done.has(JSON.stringify(change)));
}

/**
 * The family's records with this device's unsent changes on top. Records keep
 * the order they have here, so explorers do not swap places on the screen.
 */
export function withUnsent(family: JournalRecord[], unsent: Change[], here: JournalRecord[]): JournalRecord[] {
  const records = byKey(family);
  for (const change of unsent) {
    if ("save" in change) records.set(changeKey(change), change.save);
    else records.delete(changeKey(change));
  }
  const place = new Map(here.map((record, index) => [keyOf(record), index]));
  return [...records].toSorted(([a], [b]) => (place.get(a) ?? here.length) - (place.get(b) ?? here.length)).map(([, record]) => record);
}

const near = (day: string, by: number) => new Date(Date.parse(day) + by * 86_400_000).toISOString().slice(0, 10);

/** What was found, or where the stamp is from. */
const of = (record: Extract<JournalRecord, { on: string }>) => (record.type === "sighting" ? `species ${record.species_id}` : `place ${record.place_id}`);

/**
 * Brings one journal into another. Explorers with the same nickname are the
 * same person, and what both journals already have is not added twice.
 */
export function joinJournals(family: JournalRecord[], other: JournalRecord[]): JournalRecord[] {
  let records = [...family];
  const people = new Map<string, string>();
  for (const member of other) {
    if (member.type !== "member") continue;
    const nickname = member.nickname.trim().toLowerCase();
    const known = records.find((record) => record.type === "member" && (record.id === member.id || record.nickname.trim().toLowerCase() === nickname));
    people.set(member.id, known?.id ?? member.id);
    if (!known) records.push(member);
  }
  const who = (ids: string[]) => [...new Set(ids.flatMap((id) => people.get(id) ?? []))];

  // Finds and stamps first: a visit that was only made by one is not needed if the family already has it.
  const finds = other.flatMap((record) => {
    if (record.type !== "sighting" && record.type !== "stamp") return [];
    const member_ids = who(record.member_ids).filter((id) => !records.some((entry) => "on" in entry && entry.park_id === record.park_id && of(entry) === of(record) && entry.member_ids.includes(id)));
    return member_ids.length && !records.some((entry) => entry.type === record.type && entry.id === record.id) ? [{ ...record, member_ids }] : [];
  });
  /** What each visit is called in the joined journal. */
  const visits = new Map<string, string>();
  for (const visit of other) {
    if (visit.type !== "visit") continue;
    const its = finds.filter((find) => find.visit_id === visit.id);
    const member_ids = visit.started_by === "find" ? [...new Set(its.flatMap((find) => find.member_ids))] : who(visit.member_ids);
    if (!member_ids.length) continue;
    const joined = records.find((record) => record.type === "visit" && (record.id === visit.id
      || (record.park_id === visit.park_id && visit.start_on <= near(record.end_on, 1) && visit.end_on >= near(record.start_on, -1))));
    if (joined?.type !== "visit") {
      records.push({ ...visit, member_ids });
    } else {
      records = records.map((record) => (record !== joined ? record : {
        ...joined, member_ids: [...new Set([...joined.member_ids, ...member_ids])],
        start_on: visit.start_on < joined.start_on ? visit.start_on : joined.start_on, end_on: visit.end_on > joined.end_on ? visit.end_on : joined.end_on,
        started_by: visit.started_by === "person" ? visit.started_by : joined.started_by,
      }));
    }
    visits.set(visit.id, joined?.id ?? visit.id);
    records.push(...its.map((find) => ({ ...find, visit_id: joined?.id ?? visit.id })));
  }
  for (const photo of other) {
    if (photo.type !== "photo" || records.some((record) => record.type === "photo" && record.id === photo.id)) continue;
    const visit_id = photo.visit_id && visits.get(photo.visit_id);
    if (visit_id || !photo.visit_id) records.push({ ...photo, visit_id: visit_id || null });
  }
  for (const wish of other) {
    if (wish.type !== "wishlist_item") continue;
    const member_id = people.get(wish.member_id);
    if (!member_id || records.some((record) => record.type === "wishlist_item" && record.member_id === member_id && record.park_id === wish.park_id)) continue;
    records.push({ ...wish, member_id });
  }
  return records;
}

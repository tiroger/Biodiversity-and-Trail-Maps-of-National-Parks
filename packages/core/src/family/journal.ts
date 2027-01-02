import type { RecordOf } from "./records.ts";

/**
 * Sightings, stamps and badges. This file also runs in the browser with its types
 * removed, so it imports nothing except types.
 */
type Member = RecordOf<"member">;
type Visit = RecordOf<"visit">;
type Sighting = RecordOf<"sighting">;
type Stamp = RecordOf<"stamp">;
type Wish = RecordOf<"wishlist_item">;
type Photo = RecordOf<"photo">;
export type JournalRecord = Member | Visit | Sighting | Stamp | Wish | Photo;

/** What the badge rules need to know about one sighting. */
export type Find = {
  sighting_id: string;
  on: string;
  park_id: string;
  /** The same for one living thing in every park, whatever name a park files it under. */
  kind: string;
  group: string;
  needs_protection: boolean;
};

export type BadgeProgress = {
  badge_id: string;
  name: string;
  icon: string;
  /** Finds needed for each level. */
  steps: number[];
  level: number;
  have: number;
  /** Null once every level is earned. */
  next: number | null;
  /** What to do for the next level, or what was done for the last one. */
  goal: string;
  earned_on: string | null;
  evidence_ids: string[];
};

type Rule = {
  id: string;
  name: string;
  icon: string;
  steps: number[];
  goal: (n: number) => string;
  /** The finds that count, one per step, oldest first. */
  counts: (finds: Find[]) => Find[];
};

function firstOfEach(finds: Find[], key: (find: Find) => string): Find[] {
  const seen = new Set<string>();
  return finds.filter((find) => !seen.has(key(find)) && seen.add(key(find)));
}
const kinds = (finds: Find[]) => firstOfEach(finds, (find) => find.kind);

/** The longest list among parks, or among days. */
function best(finds: Find[], by: (find: Find) => string, counts: (finds: Find[]) => Find[]): Find[] {
  const lists = [...new Set(finds.map(by))].map((value) => counts(finds.filter((find) => by(find) === value)));
  return lists.reduce<Find[]>((longest, list) => (list.length > longest.length ? list : longest), []);
}

const groupRule = (id: string, name: string, one: string, many: string): Rule => ({
  id: `group-${id}`, name, icon: id, steps: [3, 10, 25],
  goal: (n) => (n === 1 ? `Find 1 ${one}` : `Find ${n} different ${many}`),
  counts: (finds) => kinds(finds.filter((find) => find.group === id)),
});

const RULES: Rule[] = [
  { id: "first-find", name: "First leaf", icon: "sprout", steps: [1], goal: () => "Find your first living thing", counts: kinds },
  groupRule("mammals", "Mammal tracker", "mammal", "mammals"),
  groupRule("birds", "Bird watcher", "bird", "birds"),
  groupRule("plants", "Plant finder", "plant", "plants"),
  groupRule("insects", "Bug hunter", "insect or spider", "insects or spiders"),
  groupRule("reptiles", "Scales and frogs", "reptile or amphibian", "reptiles or amphibians"),
  groupRule("fish", "Fish spotter", "fish", "fish"),
  groupRule("small", "Shells and claws", "snail, crab or other small creature", "snails, crabs or other small creatures"),
  groupRule("fungi", "Fungi finder", "mushroom, lichen or alga", "mushrooms, lichens or algae"),
  {
    id: "protector", name: "Protector", icon: "heart", steps: [1, 3, 10],
    goal: (n) => `Spot ${n} living ${n === 1 ? "thing that needs" : "things that need"} protection, from far away`,
    counts: (finds) => kinds(finds.filter((find) => find.needs_protection)),
  },
  {
    id: "branches", name: "Whole tree", icon: "tree", steps: [3, 5, 7],
    goal: (n) => `Find something from ${n} branches of one park's tree`,
    counts: (finds) => best(finds, (find) => find.park_id, (list) => firstOfEach(list, (find) => find.group)),
  },
  {
    id: "old-friend", name: "Old friend", icon: "friends", steps: [1, 5, 15],
    goal: (n) => (n === 1 ? "Find the same living thing in two parks" : `Find ${n} living things again in a second park`),
    counts: (finds) => {
      const firstPark = new Map<string, string>();
      return kinds(finds.filter((find) => {
        const park = firstPark.get(find.kind);
        if (park === undefined) firstPark.set(find.kind, find.park_id);
        return park !== undefined && park !== find.park_id;
      }));
    },
  },
  {
    id: "parks", name: "Park explorer", icon: "mountain", steps: [2, 5, 10, 25],
    goal: (n) => `Find something in ${n} parks`,
    counts: (finds) => firstOfEach(finds, (find) => find.park_id),
  },
  {
    id: "big-day", name: "Big day", icon: "sun", steps: [10],
    goal: (n) => `Find ${n} living things in one day`,
    counts: (finds) => best(finds, (find) => find.on, kinds),
  },
];

/** Badges are worked out from the sightings each time, so undoing a mistake also undoes its badge. */
export function badgeProgress(finds: Find[]): BadgeProgress[] {
  const ordered = finds.toSorted((a, b) => (a.on < b.on ? -1 : a.on > b.on ? 1 : 0));
  return RULES.map(({ id, name, icon, steps, goal, counts }) => {
    const counted = counts(ordered);
    const level = steps.filter((step) => counted.length >= step).length;
    return {
      badge_id: id, name, icon, steps, level, have: counted.length, next: steps[level] ?? null,
      goal: goal(steps[level] ?? steps.at(-1)!),
      earned_on: level ? counted[steps[level - 1]! - 1]!.on : null,
      evidence_ids: counted.map((find) => find.sighting_id),
    };
  });
}

/** The badge closest to its next level that this park's list can help with. */
export function nextBadge(badges: BadgeProgress[], groupsHere: string[]): BadgeProgress | null {
  const open = badges.filter((badge) => badge.next !== null && (!badge.badge_id.startsWith("group-") || groupsHere.includes(badge.icon)));
  const closeness = (badge: BadgeProgress) => badge.have / badge.next!;
  return open.reduce<BadgeProgress | null>((nearest, badge) => (nearest && closeness(nearest) >= closeness(badge) ? nearest : badge), null);
}

const nextDay = (day: string, by: number): string => new Date(Date.parse(day) + by * 86_400_000).toISOString().slice(0, 10);

/** What a person did on one day of a visit, and so what needs that visit. */
const onVisit = (record: JournalRecord): record is Sighting | Stamp => record.type === "sighting" || record.type === "stamp";

/**
 * A find or a stamp belongs to a visit, so this joins a visit to that park on
 * the same or a neighbouring day, or starts one.
 */
function during(records: JournalRecord[], { member_id, park_id, on }: { member_id: string; park_id: string; on: string }, newId: () => string): { visit: Visit; others: JournalRecord[] } {
  const joined = records.find((record): record is Visit =>
    record.type === "visit" && record.park_id === park_id && on >= nextDay(record.start_on, -1) && on <= nextDay(record.end_on, 1));
  const visit: Visit = joined
    ? {
      ...joined, start_on: on < joined.start_on ? on : joined.start_on, end_on: on > joined.end_on ? on : joined.end_on,
      member_ids: [...new Set([...joined.member_ids, member_id])],
    }
    : { type: "visit", id: newId(), park_id, start_on: on, end_on: on, member_ids: [member_id], trip_id: null, started_by: "find" };
  return { visit, others: records.filter((record) => record !== joined) };
}

/** Adds one person's sighting, once for each park. */
export function addSighting(
  records: JournalRecord[],
  find: { member_id: string; park_id: string; species_id: string; label: string; on: string },
  newId: () => string,
): JournalRecord[] {
  const { member_id, park_id, species_id, label, on } = find;
  if (records.some((record) => record.type === "sighting" && record.park_id === park_id && record.species_id === species_id && record.member_ids.includes(member_id))) return records;
  const { visit, others } = during(records, find, newId);
  return [...others, visit, { type: "sighting", id: newId(), visit_id: visit.id, park_id, on, member_ids: [member_id], species_id, label }];
}

/** Stamps one person's passport, once for each place. */
export function addStamp(
  records: JournalRecord[],
  stamp: { member_id: string; park_id: string; place_id: string; label: string; on: string },
  newId: () => string,
): JournalRecord[] {
  const { member_id, park_id, place_id, label, on } = stamp;
  if (records.some((record) => record.type === "stamp" && record.park_id === park_id && record.place_id === place_id && record.member_ids.includes(member_id))) return records;
  const { visit, others } = during(records, stamp, newId);
  return [...others, visit, { type: "stamp", id: newId(), visit_id: visit.id, park_id, on, member_ids: [member_id], place_id, label }];
}

/** Takes back a find or a stamp, and its visit too if nothing else tells of it. */
export function takeBack(records: JournalRecord[], id: string): JournalRecord[] {
  const gone = records.find((record): record is Sighting | Stamp => onVisit(record) && record.id === id);
  const left = records.filter((record) => record !== gone);
  if (!gone || left.some((record) => onVisit(record) && record.visit_id === gone.visit_id)) return left;
  return left.filter((record) => !(record.type === "visit" && record.id === gone.visit_id && record.started_by === "find"));
}

/** Parks one person has been to, and parks on their wishlist. */
export function parkMarks(records: JournalRecord[], memberId: string | null, stops: { park_id: string }[] = []): { been: Set<string>; want: Set<string> } {
  const been = new Set(stops.map((stop) => stop.park_id));
  const want = new Set<string>();
  for (const record of records) {
    if (record.type === "visit" && record.member_ids.includes(memberId!)) been.add(record.park_id);
    if (record.type === "wishlist_item" && record.member_id === memberId) want.add(record.park_id);
  }
  return { been, want };
}

/** Records a visit a person says they made. Finds made around the same day join it. */
export function addVisit(records: JournalRecord[], visit: { member_id: string; park_id: string; on: string }, newId: () => string): JournalRecord[] {
  const { member_id, park_id, on } = visit;
  const joined = records.find((record): record is Visit => record.type === "visit" && record.park_id === park_id && on >= nextDay(record.start_on, -1) && on <= nextDay(record.end_on, 1));
  if (!joined) return [...records, { type: "visit", id: newId(), park_id, start_on: on, end_on: on, member_ids: [member_id], trip_id: null, started_by: "person" }];
  return records.map((record) => (record !== joined ? record : {
    ...joined, start_on: on < joined.start_on ? on : joined.start_on, end_on: on > joined.end_on ? on : joined.end_on,
    member_ids: [...new Set([...joined.member_ids, member_id])], started_by: joined.started_by === "photo" ? "photo" as const : "person" as const,
  }));
}

/** A photo's own location shows that they were in the park that day, so the visit is certain and the park gives its stamp. */
export function addProvenVisit(records: JournalRecord[], visit: { member_id: string; park_id: string; on: string }, newId: () => string): JournalRecord[] {
  const { member_id, park_id, on } = visit;
  return addVisit(records, visit, newId).map((record) => (record.type === "visit" && record.park_id === park_id && record.member_ids.includes(member_id) && on >= record.start_on && on <= record.end_on
    ? { ...record, started_by: "photo" as const } : record));
}

/** Takes one person off a visit. Refuses while they have finds or stamps there, because those need their visit. */
export function removeVisit(records: JournalRecord[], visitId: string, memberId: string): JournalRecord[] {
  if (records.some((record) => onVisit(record) && record.visit_id === visitId && record.member_ids.includes(memberId))) return records;
  return withoutLostPhotos(records.flatMap((record) => {
    if (record.type !== "visit" || record.id !== visitId) return [record];
    const member_ids = record.member_ids.filter((id) => id !== memberId);
    return member_ids.length ? [{ ...record, member_ids }] : [];
  }));
}

/** A photo leaves the album with its visit. Its copy is kept, so it can be suggested again. */
export function withoutLostPhotos(records: JournalRecord[]): JournalRecord[] {
  const visits = new Set(records.flatMap((record) => (record.type === "visit" ? [record.id] : [])));
  return records.filter((record) => record.type !== "photo" || record.visit_id === null || visits.has(record.visit_id));
}

export function toggleWish(records: JournalRecord[], wish: { member_id: string; park_id: string }, newId: () => string): JournalRecord[] {
  const left = records.filter((record) => !(record.type === "wishlist_item" && record.member_id === wish.member_id && record.park_id === wish.park_id));
  return left.length < records.length ? left : [...records, { type: "wishlist_item", id: newId(), ...wish, note: null }];
}

/** Removes one person and everything that is theirs alone. */
export function removeMember(records: JournalRecord[], memberId: string): JournalRecord[] {
  return withoutLostPhotos(records.flatMap((record): JournalRecord[] => {
    if (record.type === "photo") return [record];
    if (record.type === "member") return record.id === memberId ? [] : [record];
    if (record.type === "wishlist_item") return record.member_id === memberId ? [] : [record];
    const member_ids = record.member_ids.filter((id) => id !== memberId);
    return member_ids.length ? [{ ...record, member_ids }] : [];
  }));
}

const isDay = (value: unknown) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));
const isMoment = (value: unknown) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));
const isText = (value: unknown, longest: number) => typeof value === "string" && value.length > 0 && value.length <= longest;
const isIds = (value: unknown) => Array.isArray(value) && value.length > 0 && value.every((id) => isText(id, 80));

function readable(record: any): record is JournalRecord {
  if (!isText(record?.id, 80)) return false;
  if (record.type === "member") return isText(record.nickname, 40) && isText(record.age_band, 20) && isText(record.picture, 20) && typeof record.read_aloud === "boolean";
  if (record.type === "photo") {
    return /^[0-9a-f]{24}$/.test(record.id) && isMoment(record.taken_at) && [record.width, record.height].every((side) => Number.isInteger(side) && side > 0)
      && typeof record.favorite === "boolean" && [record.park_id, record.visit_id].every((id) => id === null || isText(id, 80)) && (record.caption === null || isText(record.caption, 300));
  }
  if (!isText(record.park_id, 80)) return false;
  if (record.type === "wishlist_item") return isText(record.member_id, 80);
  if (!isIds(record.member_ids)) return false;
  if (record.type === "visit") return isDay(record.start_on) && isDay(record.end_on) && record.start_on <= record.end_on;
  if (!isDay(record.on) || !isText(record.visit_id, 80) || !isText(record.label, 200)) return false;
  return (record.type === "sighting" && isText(record.species_id, 80)) || (record.type === "stamp" && isText(record.place_id, 80));
}

/** Reads a saved journal. Entries that are damaged are left out and counted, never guessed at. */
export function readJournal(text: string): { records: JournalRecord[]; skipped: number } {
  const saved = JSON.parse(text) as { records?: unknown };
  if (!Array.isArray(saved?.records)) throw new Error("Not a park journal");
  const records = saved.records.filter(readable)
    // The first version of the page did not say what started a visit; only finds could.
    .map((record) => (record.type === "visit" ? { ...record, started_by: record.started_by ?? "find" } : record));
  return { records, skipped: saved.records.length - records.length };
}

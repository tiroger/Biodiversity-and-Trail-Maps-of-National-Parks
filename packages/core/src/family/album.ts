import type { JournalRecord } from "./journal.ts";
import type { RecordOf } from "./records.ts";

/**
 * The family's album: photos that wait to be looked through, and what happens
 * when a person adds them. This file also runs in the browser with its types
 * removed, so it imports nothing except types.
 */
type Visit = RecordOf<"visit">;
export type AlbumPhoto = RecordOf<"photo">;
/** A photo whose copy is there, whether or not it is in the album yet. */
export type LoosePhoto = Pick<AlbumPhoto, "id" | "park_id" | "taken_at" | "width" | "height" | "favorite">;

/** Photos from one park that look like one visit. */
export type Suggestion = {
  /** The same as long as its first photo is. */
  key: string;
  park_id: string;
  start_on: string;
  end_on: string;
  photos: LoosePhoto[];
  /** The visit they belong to, if the journal already has it. */
  visit: Visit | null;
};

const dayOf = (photo: Pick<AlbumPhoto, "taken_at">) => photo.taken_at.slice(0, 10);
const days = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 86_400_000;
const byTime = (a: { id: string; taken_at: string }, b: { id: string; taken_at: string }) => (a.taken_at < b.taken_at ? -1 : a.taken_at > b.taken_at ? 1 : a.id < b.id ? -1 : 1);

/** A family can spend a day or two in a park without taking a photo. A longer gap starts another visit. */
const LONGEST_GAP = 3;

/** Turns the photos that are not in the album yet into visits to look through, newest first. */
export function suggestVisits(loose: LoosePhoto[], records: JournalRecord[]): Suggestion[] {
  const kept = new Set(records.flatMap((record) => (record.type === "photo" ? [record.id] : [])));
  const waiting = Map.groupBy(loose.filter((photo) => photo.park_id !== null && !kept.has(photo.id)).toSorted(byTime), (photo) => photo.park_id!);
  const suggestions: Suggestion[] = [];
  for (const [park_id, photos] of waiting) {
    const visits = records.filter((record): record is Visit => record.type === "visit" && record.park_id === park_id);
    let open: Suggestion | undefined;
    for (const photo of photos) {
      const day = dayOf(photo);
      const visit = visits.find(({ start_on, end_on }) => days(start_on, day) >= -1 && days(end_on, day) <= 1) ?? null;
      if (open && open.visit === visit && days(open.end_on, day) <= LONGEST_GAP) {
        open.photos.push(photo);
        open.end_on = day;
      } else {
        open = { key: photo.id, park_id, start_on: day, end_on: day, photos: [photo], visit };
        suggestions.push(open);
      }
    }
  }
  return suggestions.toSorted((a, b) => (a.start_on < b.start_on ? 1 : a.start_on > b.start_on ? -1 : 0));
}

/** Puts photos in the album, on the visit they belong to or on a new one. */
export function addPhotos(
  records: JournalRecord[], { park_id, visit, photos, member_ids }: Pick<Suggestion, "park_id" | "photos" | "visit"> & { member_ids: string[] }, newId: () => string,
): { records: JournalRecord[]; visitId: string } {
  const taken = photos.map(dayOf).toSorted();
  const [first, last] = [taken[0]!, taken.at(-1)!];
  const known = records.find((record): record is Visit => record.type === "visit" && record.id === visit?.id);
  const joined: Visit = known
    ? {
      ...known, start_on: first < known.start_on ? first : known.start_on, end_on: last > known.end_on ? last : known.end_on,
      member_ids: [...new Set([...known.member_ids, ...member_ids])], started_by: "person",
    }
    : { type: "visit", id: newId(), park_id, start_on: first, end_on: last, member_ids, trip_id: null, started_by: "person" };
  const added = new Set(photos.map((photo) => photo.id));
  return {
    visitId: joined.id,
    records: [
      ...records.filter((record) => record !== known && !(record.type === "photo" && added.has(record.id))), joined,
      ...photos.map(({ id, taken_at, width, height, favorite }): AlbumPhoto => ({ type: "photo", id, park_id, visit_id: joined.id, taken_at, width, height, favorite, caption: null })),
    ],
  };
}

/** Adds or takes off one person who was on a visit. Somebody has to stay, and so does anyone with a find there. */
export function togglePresence(records: JournalRecord[], visitId: string, memberId: string): JournalRecord[] {
  return records.map((record) => {
    if (record.type !== "visit" || record.id !== visitId) return record;
    if (!record.member_ids.includes(memberId)) return { ...record, member_ids: [...record.member_ids, memberId] };
    const found = records.some((entry) => entry.type === "sighting" && entry.visit_id === visitId && entry.member_ids.includes(memberId));
    return found || record.member_ids.length === 1 ? record : { ...record, member_ids: record.member_ids.filter((id) => id !== memberId) };
  });
}

export const photosOf = (records: JournalRecord[], visitId: string): AlbumPhoto[] =>
  records.filter((record): record is AlbumPhoto => record.type === "photo" && record.visit_id === visitId).toSorted(byTime);

/** The photo that stands for a visit: a favourite if there is one, and one that is wider than it is tall. */
export function coverOf<T extends Pick<AlbumPhoto, "width" | "height" | "favorite">>(photos: T[]): T | undefined {
  const worth = (photo: T) => (photo.favorite ? 2 : 0) + (photo.width > photo.height ? 1 : 0);
  // The middle of a visit is more likely to be the place itself than its car park.
  const middle = (photos.length - 1) / 2;
  return photos.map((photo, i) => ({ photo, worth: worth(photo), off: Math.abs(i - middle) })).toSorted((a, b) => b.worth - a.worth || a.off - b.off)[0]?.photo;
}

/** The photos of each day, in order. */
export const byDay = <T extends Pick<AlbumPhoto, "taken_at">>(photos: T[]): [day: string, photos: T[]][] => [...Map.groupBy(photos, dayOf)];

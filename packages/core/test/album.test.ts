import { describe, expect, it } from "vitest";

import { addPhotos, byDay, coverOf, daysInParks, type LoosePhoto, photosOf, photoStamps, stopsOf, suggestVisits, togglePresence } from "../src/family/album.ts";
import { addProvenVisit, addSighting, addVisit, type JournalRecord, readJournal, removeMember, removeVisit } from "../src/family/journal.ts";
import { FamilyRecord } from "../src/family/records.ts";
import { joinJournals } from "../src/family/sync.ts";

const photo = (n: number, taken_at: string, more: Partial<LoosePhoto> = {}): LoosePhoto =>
  ({ id: n.toString(16).padStart(24, "0"), park_id: "pinn", taken_at, width: 1600, height: 1200, favorite: false, ...more });
let n = 0;
const newId = () => `id-${++n}`;
const add = (records: JournalRecord[], loose: LoosePhoto[], member_ids = ["m1"]) => addPhotos(records, { ...suggestVisits(loose, records)[0]!, member_ids }, newId);

describe("suggested visits", () => {
  it("keeps days close together in one visit, and splits at a longer gap or another park", () => {
    const loose = [
      photo(1, "2025-04-03T09:00:00"), photo(2, "2025-04-06T10:00:00"), photo(3, "2025-04-10T10:00:00"),
      photo(4, "2025-04-04T10:00:00", { park_id: "jotr" }), photo(5, "2025-04-04T10:00:00", { park_id: null }),
    ];
    expect(suggestVisits(loose, []).map(({ park_id, start_on, end_on, photos }) => [park_id, start_on, end_on, photos.length])).toEqual([
      ["pinn", "2025-04-10", "2025-04-10", 1], ["jotr", "2025-04-04", "2025-04-04", 1], ["pinn", "2025-04-03", "2025-04-06", 2],
    ]);
  });
  it("offers later photos to the visit the journal already has", () => {
    const records = addVisit([], { member_id: "m1", park_id: "pinn", on: "2025-04-03" }, newId);
    const [suggestion] = suggestVisits([photo(1, "2025-04-04T09:00:00")], records);
    expect(suggestion!.visit).toBe(records[0]);
    const after = addPhotos(records, { ...suggestion!, member_ids: ["m2"] }, newId);
    expect(after.records.filter((record) => record.type === "visit")).toMatchObject([{ id: after.visitId, start_on: "2025-04-03", end_on: "2025-04-04", member_ids: ["m1", "m2"] }]);
  });
  it("does not suggest what is already in the album", () => {
    const loose = [photo(1, "2025-04-03T09:00:00"), photo(2, "2025-04-03T10:00:00")];
    const { records, visitId } = add([], loose);
    expect(records.map((record) => FamilyRecord.parse(record))).toEqual(records);
    expect(photosOf(records, visitId).map(({ id }) => id)).toEqual(loose.map(({ id }) => id));
    expect(suggestVisits(loose, records)).toEqual([]);
  });
});

describe("where the family has been", () => {
  const loose = [
    photo(4, "2025-06-01T09:00:00", { park_id: "jotr" }), photo(1, "2025-04-03T09:00:00"), photo(2, "2025-04-03T12:00:00"), photo(3, "2025-04-05T10:00:00"),
    photo(5, "2025-08-01T10:00:00"), photo(6, "2025-07-01T10:00:00", { park_id: null }),
  ];
  const short = (records: JournalRecord[], photos: LoosePhoto[], who: string | null = null) => stopsOf(records, daysInParks(photos), who).map(({ park_id, start_on, end_on, visit }) => [park_id, start_on, end_on, visit !== null]);
  const fromPhotos = [["pinn", "2025-04-03", "2025-04-05", false], ["jotr", "2025-06-01", "2025-06-01", false], ["pinn", "2025-08-01", "2025-08-01", false]];
  it("knows it from the photos alone, in order, for everyone", () => {
    expect(short([], loose)).toEqual(fromPhotos);
    expect(short([], loose, "m1")).toEqual(fromPhotos);
  });
  it("opens the same photos as the album does", () => {
    expect(stopsOf([], daysInParks(loose), null).map(({ key }) => key)).toEqual(suggestVisits(loose, []).toReversed().map(({ key }) => key));
  });
  it("lets a visit in the journal say who was there, and counts it once", () => {
    const { records } = addPhotos([], { ...suggestVisits(loose, []).at(-1)!, member_ids: ["m1"] }, newId);
    expect(short(records, loose, "m1")).toEqual([["pinn", "2025-04-03", "2025-04-05", true], ...fromPhotos.slice(1)]);
    expect(short(records, loose, "m2")).toEqual(fromPhotos.slice(1));
    expect(short(records, loose)).toHaveLength(3);
  });
  it("stamps each park with photos once, on the first day, for those who were there", () => {
    const stamps = (records: JournalRecord[], who: string | null) => photoStamps(records, daysInParks(loose), who);
    const first = [{ park_id: "pinn", on: "2025-04-03" }, { park_id: "jotr", on: "2025-06-01" }];
    expect(stamps([], null)).toEqual(first);
    const { records } = addPhotos([], { ...suggestVisits(loose, []).at(-1)!, member_ids: ["m1"] }, newId);
    expect(stamps(records, "m1")).toEqual(first);
    expect(stamps(records, "m2")).toEqual([first[1], { park_id: "pinn", on: "2025-08-01" }]);
  });
  it("stamps a park that a photo has shown, without keeping the photo", () => {
    const shown = addProvenVisit([], { member_id: "m1", park_id: "zion", on: "2026-05-02" }, newId);
    expect(photoStamps(shown, [], "m1")).toEqual([{ park_id: "zion", on: "2026-05-02" }]);
    expect(photoStamps(shown, [], "m2")).toEqual([]);
    expect(photoStamps(addVisit([], { member_id: "m1", park_id: "zion", on: "2026-05-02" }, newId), [], "m1")).toEqual([]);
  });
  it("forgets a park when its photos are left out", () => {
    expect(short([], loose.filter(({ park_id }) => park_id !== "jotr")).map(([park]) => park)).toEqual(["pinn", "pinn"]);
  });
});

describe("the album", () => {
  const loose = [photo(1, "2025-04-03T09:00:00"), photo(2, "2025-04-04T10:00:00")];
  it("gives photos back when their visit or the last person on it goes", () => {
    const { records, visitId } = add([], loose);
    expect(removeVisit(records, visitId, "m1")).toEqual([]);
    expect(removeMember(records, "m1")).toEqual([]);
    const two = togglePresence(records, visitId, "m2");
    expect(photosOf(removeMember(two, "m1"), visitId)).toHaveLength(2);
  });
  it("keeps somebody on every visit, and anyone with a find there", () => {
    const { records, visitId } = add([], loose);
    expect(togglePresence(records, visitId, "m1")).toEqual(records);
    const found = addSighting(records, { member_id: "m2", park_id: "pinn", species_id: "condor", label: "Condor", on: "2025-04-03" }, newId);
    expect(togglePresence(found, visitId, "m2")).toEqual(found);
  });
  it("travels in a copy of the journal, and joins the visit that is already there", () => {
    const { records, visitId } = add([{ type: "member", id: "m1", nickname: "Pip", age_band: "5_to_7", picture: "fish", read_aloud: true, login_id: null }], loose);
    const read = readJournal(JSON.stringify({ records: [...records, { ...records.at(-1), id: "../secret" }] }));
    expect(read).toEqual({ records, skipped: 1 });
    const here = joinJournals([], records).map((record) => (record.type === "visit" ? { ...record, id: "here" } : record)).filter((record) => record.type !== "photo");
    const joined = joinJournals(here, records);
    expect(photosOf(joined, "here")).toHaveLength(2);
    expect(photosOf(joined, visitId)).toEqual([]);
    expect(joinJournals(joined, records)).toEqual(joined);
  });
  it("chooses a favourite for the cover, then a wide photo from the middle", () => {
    const tall = { width: 900, height: 1600 };
    const four = [photo(1, "2025-04-03T09:00:00"), photo(2, "2025-04-03T10:00:00", tall), photo(3, "2025-04-03T11:00:00"), photo(4, "2025-04-04T11:00:00")];
    expect(coverOf(four)).toBe(four[2]);
    expect(coverOf([...four, photo(5, "2025-04-04T12:00:00", { ...tall, favorite: true })])!.favorite).toBe(true);
    expect(coverOf([])).toBeUndefined();
    expect(byDay(four).map(([day, photos]) => [day, photos.length])).toEqual([["2025-04-03", 3], ["2025-04-04", 1]]);
  });
});

import { describe, expect, it } from "vitest";

import { pictureNames, suitable, thumbnail, toPicture } from "../src/facts/pictures.ts";
import type { Find, JournalRecord } from "../src/family/journal.ts";
import { addProvenVisit, addSighting, addStamp, addVisit, badgeProgress, nextBadge, parkMarks, readJournal, removeMember, removeVisit, takeBack, toggleWish } from "../src/family/journal.ts";
import { FamilyRecord } from "../src/family/records.ts";

const find = (kind: string, more: Partial<Find> = {}): Find =>
  ({ sighting_id: `s-${kind}-${more.park_id ?? "yell"}`, on: "2027-06-01", park_id: "yell", kind, group: "birds", needs_protection: false, ...more });
const badge = (finds: Find[], id: string) => badgeProgress(finds).find((entry) => entry.badge_id === id)!;

describe("badges", () => {
  it("starts with none earned and a first goal", () => {
    const badges = badgeProgress([]);
    expect(badges.every((entry) => entry.level === 0 && entry.earned_on === null)).toBe(true);
    expect(new Set(badges.map((entry) => entry.badge_id)).size).toBe(badges.length);
    expect(nextBadge(badges, ["birds"])!.goal).toBe("Find your first living thing");
  });
  it("counts each kind once and dates the badge by the find that earned it", () => {
    const finds = [find("heron", { on: "2027-06-04" }), find("robin"), find("robin", { park_id: "zion", on: "2027-06-02" }), find("owl", { on: "2027-06-03" })];
    expect(badge(finds, "group-birds")).toMatchObject({ have: 3, level: 1, next: 10, earned_on: "2027-06-04", goal: "Find 10 different birds" });
    expect(badge(finds.slice(1), "group-birds")).toMatchObject({ have: 2, level: 0, next: 3, earned_on: null });
  });
  it("sees an old friend only in a different park", () => {
    expect(badge([find("elk"), find("elk", { on: "2027-06-02" })], "old-friend").level).toBe(0);
    expect(badge([find("elk"), find("elk", { park_id: "zion" })], "old-friend").level).toBe(1);
  });
  it("counts branches within one park, and a big day within one day", () => {
    const groups = ["birds", "plants", "fish"];
    expect(badge(groups.map((group) => find(group, { group })), "branches").level).toBe(1);
    expect(badge(groups.map((group, i) => find(group, { group, park_id: `p${i}` })), "branches").have).toBe(1);
    const ten = Array.from({ length: 10 }, (_, i) => find(`k${i}`));
    expect(badge(ten, "big-day").level).toBe(1);
    expect(badge(ten.map((entry, i) => ({ ...entry, on: `2027-06-${10 + i}` })), "big-day").have).toBe(1);
  });
  it("stops at the last level", () => {
    expect(badge([find("robin")], "first-find")).toMatchObject({ level: 1, next: null, goal: "Find your first living thing" });
  });
  it("suggests only branches this park has", () => {
    const finds = [find("trout", { group: "fish" }), find("perch", { group: "fish" })];
    expect(nextBadge(badgeProgress(finds), ["fish"])!.badge_id).toBe("group-fish");
    expect(nextBadge(badgeProgress(finds), ["birds"])!.badge_id).not.toBe("group-fish");
  });
});

describe("sightings", () => {
  let n = 0;
  const newId = () => `id-${++n}`;
  const add = (records: JournalRecord[], species_id: string, on: string, member_id = "m3", park_id = "yell") =>
    addSighting(records, { member_id, park_id, species_id, label: species_id, on }, newId);
  const count = (records: JournalRecord[], type: string) => records.filter((record) => record.type === type).length;

  it("makes records the family store accepts, joining days into one visit", () => {
    let records = add([], "bison-bison", "2027-06-02");
    records = add(records, "canis-lupus", "2027-06-03");
    records = add(records, "canis-lupus", "2027-06-01", "m4");
    expect(records.map((record) => FamilyRecord.parse(record))).toEqual(records);
    const visits = records.filter((record) => record.type === "visit");
    expect(visits).toHaveLength(1);
    expect(visits[0]).toMatchObject({ start_on: "2027-06-01", end_on: "2027-06-03", member_ids: ["m3", "m4"] });
    expect(count(add(records, "canis-lupus", "2027-08-01", "m1"), "visit")).toBe(2);
    expect(count(add(records, "canis-lupus", "2027-06-02", "m1", "zion"), "visit")).toBe(2);
  });
  it("records the same thing once per person and park", () => {
    const records = add([], "bison-bison", "2027-06-02");
    expect(add(records, "bison-bison", "2027-06-09")).toBe(records);
  });
  it("removes the visit with its last sighting", () => {
    const two = add(add([], "bison-bison", "2027-06-02"), "canis-lupus", "2027-06-02");
    const ids = two.flatMap((record) => (record.type === "sighting" ? record.id : []));
    const one = takeBack(two, ids[0]!);
    expect([count(one, "sighting"), count(one, "visit")]).toEqual([1, 1]);
    expect(takeBack(one, ids[1]!)).toEqual([]);
  });
});

describe("passport stamps", () => {
  let n = 0;
  const newId = () => `p-${++n}`;
  const stamp = { member_id: "m3", park_id: "yell", place_id: "old-faithful", label: "Old Faithful", on: "2027-06-02" };

  it("joins the visit of a find, and is kept once for each place and person", () => {
    const records = addStamp(addSighting([], { member_id: "m3", park_id: "yell", species_id: "bison-bison", label: "Bison", on: "2027-06-01" }, newId), stamp, newId);
    expect(records.map((record) => FamilyRecord.parse(record))).toEqual(records);
    expect(records.filter((record) => record.type === "visit")).toMatchObject([{ start_on: "2027-06-01", end_on: "2027-06-02", started_by: "find" }]);
    expect(addStamp(records, { ...stamp, on: "2027-06-09" }, newId)).toBe(records);
    expect(addStamp(records, { ...stamp, member_id: "m4" }, newId).filter((record) => record.type === "stamp")).toHaveLength(2);
  });
  it("needs its visit, and takes it along when it was the only sign of it", () => {
    const records = addStamp([], stamp, newId);
    const visit = records.find((record) => record.type === "visit")!;
    expect(removeVisit(records, visit.id, "m3")).toBe(records);
    expect(takeBack(records, records.find((record) => record.type === "stamp")!.id)).toEqual([]);
    expect(readJournal(JSON.stringify({ records }))).toEqual({ records, skipped: 0 });
    expect(readJournal(JSON.stringify({ records: [{ ...records[1], place_id: "" }] })).skipped).toBe(1);
  });
});

describe("visits and wishes", () => {
  let n = 0;
  const newId = () => `v-${++n}`;
  const bison = { member_id: "m3", park_id: "yell", species_id: "bison-bison", label: "Bison", on: "2027-06-02" };
  const visit = { member_id: "m3", park_id: "yell", on: "2027-06-01" };

  it("keeps a visit a person added when its finds are taken back", () => {
    for (const records of [addSighting(addVisit([], visit, newId), bison, newId), addVisit(addSighting([], bison, newId), visit, newId)]) {
      expect(records.map((record) => FamilyRecord.parse(record))).toEqual(records);
      const left = takeBack(records, records.find((record) => record.type === "sighting")!.id);
      expect(left).toMatchObject([{ type: "visit", start_on: "2027-06-01", end_on: "2027-06-02", started_by: "person" }]);
    }
  });
  it("keeps a visit that a photo has shown, whatever comes before or after", () => {
    const proof = { member_id: "m3", park_id: "yell", on: "2027-06-02" };
    for (const records of [addSighting(addProvenVisit([], proof, newId), bison, newId), addProvenVisit(addSighting([], bison, newId), proof, newId), addVisit(addProvenVisit([], proof, newId), visit, newId)]) {
      expect(records.map((record) => FamilyRecord.parse(record))).toEqual(records);
      expect(records.filter((record) => record.type === "visit")).toMatchObject([{ started_by: "photo" }]);
      const found = records.find((record) => record.type === "sighting");
      if (found) expect(takeBack(records, found.id)).toMatchObject([{ type: "visit", started_by: "photo" }]);
    }
  });
  it("does not remove a visit that has finds", () => {
    const records = addSighting([], bison, newId);
    const { id } = records.find((record) => record.type === "visit")!;
    expect(removeVisit(records, id, "m3")).toBe(records);
    const shared = addVisit(addVisit([], visit, newId), { ...visit, member_id: "m4" }, newId);
    expect(removeVisit(shared, shared[0]!.id, "m3")).toMatchObject([{ member_ids: ["m4"] }]);
  });
  it("marks parks for one person", () => {
    let records = toggleWish(addVisit([], visit, newId), { member_id: "m3", park_id: "zion" }, newId);
    expect(records.map((record) => FamilyRecord.parse(record))).toEqual(records);
    expect(parkMarks(records, "m3")).toEqual({ been: new Set(["yell"]), want: new Set(["zion"]) });
    expect(parkMarks(records, "m4").been.size).toBe(0);
    records = toggleWish(records, { member_id: "m3", park_id: "zion" }, newId);
    expect(parkMarks(records, "m3").want.size).toBe(0);
  });
  it("removes a person without touching anyone else", () => {
    const records = addSighting(addSighting([], bison, newId), { ...bison, member_id: "m4" }, newId);
    const left = removeMember(records, "m3");
    expect(left.every((record) => !("member_ids" in record) || record.member_ids.join() === "m4")).toBe(true);
    expect(left.filter((record) => record.type === "sighting")).toHaveLength(1);
  });
});

describe("saved copies", () => {
  it("reads back what was saved and leaves out damaged entries", () => {
    const records = addSighting([], { member_id: "m3", park_id: "yell", species_id: "bison-bison", label: "Bison", on: "2027-06-02" }, () => crypto.randomUUID());
    expect(readJournal(JSON.stringify({ records }))).toEqual({ records, skipped: 0 });
    const old = records.map(({ ...record }) => { if (record.type === "visit") delete (record as Partial<typeof record>).started_by; return record; });
    expect(readJournal(JSON.stringify({ records: old })).records).toEqual(records);
    const damaged = [{ ...records[1], on: "yesterday" }, { type: "trip", id: "t1" }, null];
    expect(readJournal(JSON.stringify({ records: [...records, ...damaged] }))).toEqual({ records, skipped: 3 });
    expect(() => readJournal("[]")).toThrow("Not a park journal");
  });
});

describe("species photos", () => {
  const page = (license: string, artist = '<a href="x">A. Person</a>', mime = "image/jpeg") => ({
    title: "File:Elk.jpg",
    imageinfo: [{ thumburl: "https://thumb.example/500px-Elk.jpg?utm_source=x", descriptionurl: "https://commons.example/Elk", mime, extmetadata: { LicenseShortName: { value: license }, Artist: { value: artist } } }],
  });
  it("keeps the author and licence, and drops tracking from the address", () => {
    expect(toPicture("Cervus canadensis", page("CC BY-SA 4.0"))).toMatchObject({ artist: "A. Person", license: "CC BY-SA 4.0", url: "https://thumb.example/500px-Elk.jpg" });
  });
  it("refuses photos it cannot reuse or credit", () => {
    expect(toPicture("A b", page("GFDL"))).toBeNull();
    expect(toPicture("A b", page("CC BY-NC 2.0"))).toBeNull();
    expect(toPicture("A b", page("CC BY 4.0", ""))).toBeNull();
    expect(toPicture("A b", page("Public domain", ""))!.artist).toBe("Author not named");
    expect(toPicture("A b", page("CC0", "x", "image/svg+xml"))).toBeNull();
  });
  it("looks up the American animal behind an old name", () => {
    expect(pictureNames("Cervus elaphus")).toEqual(["Cervus canadensis"]);
    expect(pictureNames("Cervus elaphus roosevelti")).toEqual(["Cervus elaphus roosevelti", "Cervus canadensis"]);
    expect(pictureNames("Canis lupus familiaris")).toEqual(["Canis familiaris"]);
    expect(pictureNames("Canis lupus")).toEqual(["Canis lupus"]);
  });
  it("asks for a thumbnail where Commons gave the original", () => {
    expect(thumbnail("https://upload.wikimedia.org/wikipedia/commons/5/53/Snake.jpg")).toBe("https://thumb.wikimedia.org/wikipedia/commons/thumb/5/53/Snake.jpg/250px-Snake.jpg");
    const already = "https://thumb.wikimedia.org/wikipedia/commons/thumb/5/53/Snake.jpg/500px-Snake.jpg";
    expect(thumbnail(already)).toBe(already);
  });
  it("skips bones, museum trays and maps", () => {
    expect(["Elk skull.jpg", "Elk_MHNT.jpg", "Elk range map.png", "Elk.svg"].some(suitable)).toBe(false);
    expect(["Bull elk in Yellowstone.jpg", "Orange-crowned Warbler.jpg", "Plateau lizard.jpg"].every(suitable)).toBe(true);
  });
});

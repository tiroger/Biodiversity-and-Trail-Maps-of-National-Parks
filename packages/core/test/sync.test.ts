import { describe, expect, it } from "vitest";

import { addSighting, addStamp, addVisit, type JournalRecord, removeMember, toggleWish } from "../src/family/journal.ts";
import { SharedRecord } from "../src/family/records.ts";
import { addChanges, type Change, changesBetween, dropSent, joinJournals, sameRecords, withUnsent } from "../src/family/sync.ts";

const member = (id: string, nickname: string): JournalRecord => ({ type: "member", id, nickname, age_band: "8_to_10", picture: "birds", read_aloud: false, login_id: null });
const ids = (prefix: string) => { let n = 0; return () => `${prefix}${++n}`; };
const saw = (records: JournalRecord[], who: string, species: string, on: string, newId: () => string, park = "yell") =>
  addSighting(records, { member_id: who, park_id: park, species_id: species, label: species, on }, newId);
const only = <T extends JournalRecord["type"]>(records: JournalRecord[], type: T) => records.filter((record): record is Extract<JournalRecord, { type: T }> => record.type === type);
/** Every find belongs to a visit that exists and that its finder was on. */
const sound = (records: JournalRecord[]) => only(records, "sighting").every((find) => {
  const visit = only(records, "visit").find((entry) => entry.id === find.visit_id);
  return visit && visit.start_on <= find.on && visit.end_on >= find.on && find.member_ids.every((id) => visit.member_ids.includes(id));
}) && records.every((record) => SharedRecord.safeParse(record).success);

describe("sending changes", () => {
  const start = [member("fern", "Fern"), member("pip", "Pip")];
  it("sends only what changed", () => {
    const after = saw(start, "fern", "elk", "2027-06-01", ids("a"));
    expect(changesBetween(start, after).map((change) => ("save" in change ? change.save.type : change.remove))).toEqual(["visit", "sighting"]);
    expect(changesBetween(after, after.map((record) => ({ ...record })))).toEqual([]);
    expect(changesBetween(after, start)).toEqual([{ remove: { type: "visit", id: "a1" } }, { remove: { type: "sighting", id: "a2" } }]);
  });
  it("leaves other people's records alone when someone is removed", () => {
    const records = saw(saw(start, "fern", "elk", "2027-06-01", ids("a")), "pip", "owl", "2027-07-01", ids("b"));
    expect(changesBetween(records, removeMember(records, "pip")).every((change) => "remove" in change)).toBe(true);
  });
  it("replays a device's unsent changes over what another device sent", () => {
    const base = saw(start, "fern", "elk", "2027-06-01", ids("a"));
    const mine = toggleWish(base, { member_id: "fern", park_id: "zion" }, ids("w"));
    const theirs = saw(base, "pip", "owl", "2027-06-01", ids("b"));
    const merged = withUnsent(theirs, changesBetween(base, mine), mine);
    expect(only(merged, "sighting")).toHaveLength(2);
    expect(only(merged, "wishlist_item")).toHaveLength(1);
    expect(only(merged, "member").map((entry) => entry.id)).toEqual(["fern", "pip"]);
    expect(sound(merged)).toBe(true);
  });
  it("drops a record another device removed, unless it was changed here", () => {
    const wished = toggleWish(start, { member_id: "fern", park_id: "zion" }, ids("w"));
    expect(withUnsent(start, [], wished)).toEqual(start);
    expect(withUnsent(start, changesBetween(start, wished), wished)).toEqual(wished);
  });
  it("keeps the newest change to a record, and a change made while sending", () => {
    const first: Change = { save: member("fern", "Fern") };
    const second: Change = { save: member("fern", "Ferny") };
    expect(addChanges([first], [second])).toEqual([second]);
    expect(dropSent([second], [first])).toEqual([second]);
    expect(dropSent([first], [first])).toEqual([]);
  });
  it("compares journals whatever their order", () => {
    const [fern, pip] = start as [JournalRecord, JournalRecord];
    expect(sameRecords([fern, pip], [pip, Object.fromEntries(Object.entries(fern).toReversed()) as JournalRecord])).toBe(true);
    expect(sameRecords([fern, pip], [fern, member("pip", "Pippa")])).toBe(false);
  });
});

describe("bringing a device's journal into the family's", () => {
  const family = saw(saw([member("f1", "Fern")], "f1", "elk", "2027-06-01", ids("a")), "f1", "owl", "2027-06-02", ids("b"));
  it("treats the same nickname as the same person", () => {
    const device = saw([member("d1", " fern"), member("d2", "Pip")], "d1", "bison", "2027-06-03", ids("d"));
    const joined = joinJournals(family, device);
    expect(only(joined, "member").map((entry) => entry.nickname)).toEqual(["Fern", "Pip"]);
    expect(only(joined, "visit")).toHaveLength(1);
    expect(only(joined, "visit")[0]).toMatchObject({ start_on: "2027-06-01", end_on: "2027-06-03", member_ids: ["f1"] });
    expect(only(joined, "sighting").map((find) => find.member_ids)).toEqual([["f1"], ["f1"], ["f1"]]);
    expect(sound(joined)).toBe(true);
  });
  it("adds nothing the family already has", () => {
    expect(sameRecords(joinJournals(family, family), family)).toBe(true);
    // The same find on another day is still the same find, so it brings no visit either.
    expect(joinJournals(family, saw([member("d1", "Fern")], "d1", "elk", "2027-08-01", ids("d")))).toEqual(family);
    const wish = toggleWish([member("d1", "Fern")], { member_id: "d1", park_id: "zion" }, ids("w"));
    expect(only(joinJournals(joinJournals(family, wish), wish), "wishlist_item")).toHaveLength(1);
  });
  it("brings stamps along once", () => {
    const place = { park_id: "yell", place_id: "old-faithful", label: "Old Faithful", on: "2027-06-03" };
    const device = addStamp([member("d1", "Fern")], { member_id: "d1", ...place }, ids("d"));
    const joined = joinJournals(family, device);
    expect(only(joined, "stamp")).toMatchObject([{ member_ids: ["f1"], visit_id: only(joined, "visit")[0]!.id }]);
    expect(only(joined, "visit")).toMatchObject([{ end_on: "2027-06-03" }]);
    expect(joinJournals(joined, addStamp([member("d1", "Fern")], { member_id: "d1", ...place, on: "2027-09-01" }, ids("e")))).toEqual(joined);
  });
  it("keeps a visit someone added themselves", () => {
    const device = addVisit([member("d1", "Fern")], { member_id: "d1", park_id: "zion", on: "2026-04-01" }, ids("v"));
    const joined = joinJournals(family, device);
    expect(only(joined, "visit").find((visit) => visit.park_id === "zion")).toMatchObject({ member_ids: ["f1"], started_by: "person" });
  });
  it("leaves out records that belong to nobody", () => {
    const device = saw([member("d1", "Fern")], "ghost", "bison", "2027-06-03", ids("d"));
    expect(joinJournals(family, device)).toEqual(family);
  });
});

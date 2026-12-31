import { inject, describe, expect, it } from "vitest";

import { openFacts } from "../src/facts/database.ts";
import type { RecordOf } from "../src/family/records.ts";
import { acceptDraft } from "../src/family/records.ts";
import { runTool } from "../src/tools/index.ts";
import { family } from "./fixtures/family.ts";

/**
 * Questions a family would ask, each answered from tool results alone.
 * If the data model cannot answer one, the model is wrong, not the prompt.
 */
const drafts: RecordOf<"ai_draft">[] = [];
const context = {
  facts: openFacts(inject("factsPath")),
  family,
  model: "test-model",
  now: new Date("2026-12-30T12:00:00Z"),
  newId: () => `draft-${drafts.length + 1}`,
  saveDraft: async (draft: RecordOf<"ai_draft">) => void drafts.push(draft),
};

async function ask(tool: string, input: object): Promise<any> {
  const outcome = await runTool(tool, input, context);
  if (!outcome.ok) throw new Error(outcome.error);
  return outcome.result;
}
const ids = (result: any): string[] => result.parks.map((park: any) => park.park_id);

describe("planning", () => {
  it("Which parks within 400 miles have an easy hike and open camping in April?", async () => {
    const result = await ask("find_parks", { max_miles: 400, easy_trail: true, camping_open_in_month: 4 });
    expect(ids(result)).toEqual(["arch", "grsa"]);
    expect(result.notes).toContain("55 of 64 parks have no clear campground season data and could not match.");
  });
  it("Which park we haven't visited is closest to home?", async () => {
    expect(ids(await ask("find_parks", { visited: false, sort: "distance", limit: 1 }))).toEqual(["romo"]);
  });
  it("Which Utah parks are left?", async () => {
    expect(ids(await ask("find_parks", { states: ["UT"], visited: false }))).toEqual(["arch", "cany", "care"]);
  });
  it("Which wishlist park is nearest to Yellowstone?", async () => {
    expect(ids(await ask("find_parks", { on_wishlist: true, near_park: "Yellowstone", sort: "distance" }))).toEqual(["grte", "glac", "acad"]);
  });
  it("Do we need a reservation for Acadia?", async () => {
    const { park, sources } = await ask("park_details", { park: "Acadia" });
    expect(park.timed_entry).toBe("some_places"); // Only the Cadillac summit road.
    expect(park.timed_entry_note).toMatch(/not required for any other areas/);
    expect(sources).toContainEqual({ source_id: "nps-api", name: "National Park Service", fetched_on: "2026-12-30" });
  });
  it("Is Chiricahua free? (NPS lists no fee, which is not the same as free)", async () => {
    const { park } = await ask("park_details", { park: "chir" });
    expect(park).toMatchObject({ vehicle_fee_usd: null, timed_entry: "unknown" });
  });
  it("Where can we stargaze for $35 a car or less?", async () => {
    const result = await ask("find_parks", { activity: "stargazing", max_vehicle_fee_usd: 35 });
    expect(ids(result)).toEqual(["acad", "kica", "sequ"]);
    expect(result.notes).toHaveLength(2);
  });
  it("When is camping open at Sequoia? (its campgrounds share an NPS code with Kings Canyon)", async () => {
    const { campgrounds } = await ask("park_details", { park: "Sequoia", sections: ["campgrounds"] });
    expect(campgrounds).toHaveLength(1);
    expect(campgrounds[0]).toMatchObject({ name: "Lodgepole Campground", open_months: "6,7,8,9,10", part_open_months: "5,11", unknown_months: null });
  });
  it("What short hikes can we do in Acadia with the dog?", async () => {
    const result = await ask("find_things_to_do", { park: "Acadia", activity: "hiking", max_minutes: 60, pets: true });
    expect(result.total).toBeGreaterThan(0);
    expect(result.things.every((thing: any) => thing.minutes_max <= 60 && thing.pets_allowed === "yes")).toBe(true);
    expect(result.notes[0]).toMatch(/NPS gives no length/);
  });
  it("Which parks are good in April?", async () => {
    expect(ids(await ask("find_parks", { good_in_month: 4 }))).toEqual(["arch"]);
  });
  it("Plan a weekend at Great Sand Dunes", async () => {
    const stop = { trail_id: null, campground_id: null, note: null };
    const plan = {
      title: "Dunes weekend", start_on: "2027-05-01", end_on: "2027-05-02",
      days: [
        { on: "2027-05-01", park_id: "grsa", stops: [{ ...stop, kind: "campground", title: "Dunes Camp", campground_id: "grsa-dunes" }] },
        { on: "2027-05-02", park_id: "grsa", stops: [{ ...stop, kind: "hike", title: "Creek Walk", trail_id: "grsa-creek" }] },
      ],
    };
    expect(await ask("propose_trip", { plan })).toMatchObject({ status: "pending" });
    const draft = drafts.at(-1)!;
    expect(() => acceptDraft([...family, draft], draft.id, "m3", "t1")).toThrow("Only an adult");
    const [accepted, trip] = acceptDraft([...family, draft], draft.id, "m1", "t1");
    expect(accepted.status).toBe("accepted");
    expect(trip).toMatchObject({ type: "trip", title: "Dunes weekend", member_ids: ["m1", "m2", "m3", "m4"] });

    const wrongPark = structuredClone(plan);
    wrongPark.days[1]!.stops[0] = { ...stop, kind: "hike", title: "Made up", trail_id: "romo-lake" };
    await expect(ask("propose_trip", { plan: wrongPark })).rejects.toThrow('trail "romo-lake" is not in grsa');
    expect(drafts).toHaveLength(1);
  });
});

describe("parks", () => {
  it("How many national parks are in California?", async () => {
    expect((await ask("find_parks", { states: ["CA"] })).total).toBe(9);
  });
  it("What are the three oldest parks?", async () => {
    expect(ids(await ask("find_parks", { sort: "established", limit: 3 }))).toEqual(["yell", "sequ", "yose"]);
  });
  it("What is the biggest park we've been to?", async () => {
    expect(ids(await ask("find_parks", { visited: true, sort: "acres", order: "desc", limit: 1 }))).toEqual(["yell"]);
  });
});

describe("wildlife", () => {
  it("Where can we see grizzly bears? (filed under several scientific names)", async () => {
    const { species } = await ask("search_species", { name: "grizzly bear" });
    const bear = species.find((entry: any) => entry.common_name === "Grizzly Bear");
    expect(bear.scientific_names.length).toBeGreaterThan(1);
    expect(bear.parks.map((park: any) => park.park_id)).toEqual(expect.arrayContaining(["dena", "glac", "grte", "yell"]));
  });
  it("Which Everglades mammals need protection?", async () => {
    const { species } = await ask("search_species", { park: "Everglades", category: "mammal", conservation: ["endangered", "threatened"] });
    expect(species.map((entry: any) => entry.common_name)).toEqual(expect.arrayContaining(["Florida Panther", "West Indian Manatee"]));
  });
  it("What birds are at Gateway Arch? (no list, so say so)", async () => {
    const result = await ask("search_species", { park: "Gateway Arch", category: "bird" });
    expect(result.total).toBe(0);
    expect(result.notes).toContain("Gateway Arch National Park has no species list, so an empty result says nothing about it.");
  });
  it("Which Yellowstone mammals have we already seen?", async () => {
    const { species } = await ask("search_species", { park: "yell", category: "mammal", seen_by_family: true });
    expect(species.map((entry: any) => entry.common_name)).toEqual(["American Bison"]);
  });
});

describe("our history", () => {
  it("How many parks has Pip visited?", async () => {
    expect((await ask("family_history", { kind: "visit", member: "pip" })).totals).toEqual({ records: 3, parks: 3 });
  });
  it("When were we last in Zion?", async () => {
    expect((await ask("family_history", { kind: "visit", park: "Zion", limit: 1 })).records[0]).toMatchObject({ start_on: "2026-04-03", members: ["Maple", "Pip"] });
  });
  it("How many nights did we camp each year?", async () => {
    const { totals, groups } = await ask("family_history", { kind: "camp_stay", group_by: "year" });
    expect(totals.nights).toBe(8);
    expect(groups).toEqual([{ year: "2026", records: 1, parks: 1, nights: 2 }, { year: "2025", records: 2, parks: 2, nights: 6 }]);
  });
  it("Who has hiked the most miles? (and which hikes have no distance)", async () => {
    const { groups } = await ask("family_history", { kind: "hike", group_by: "member" });
    const miles = Object.fromEntries(groups.map((group: any) => [group.member, group.miles]));
    expect(miles).toEqual({ Maple: 5.1, Cedar: 5.1, Fern: 5.1, Pip: 2.9 });
    expect(groups.find((group: any) => group.member === "Fern").hikes_without_distance).toBe(1);
  });
});

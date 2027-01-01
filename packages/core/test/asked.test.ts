import { describe, expect, inject, it } from "vitest";

import { askedPark, askedSpecies, askedThing } from "../src/facts/asked.ts";
import { writeHelperFacts } from "../src/facts/helper-facts.ts";
import { openFacts } from "../src/facts/open.ts";
import { publicToolDefinitions, runTool } from "../src/tools/index.ts";

const facts = openFacts(inject("factsPath"));
const run = async (tool: string, input: object, db = facts): Promise<any> => { const outcome = await runTool(tool, input, { facts: db, family: [] } as any); return outcome.ok ? outcome.result : outcome.error; };

describe("what the helper reads", () => {
  it("offers tools for parks, living things, things to do and camping, and none about the family", () => {
    expect(publicToolDefinitions.map(({ name }) => name)).toEqual(["find_parks", "park_details", "find_campgrounds", "find_campsites", "find_things_to_do", "search_species"]);
    for (const { input_schema } of publicToolDefinitions) expect(Object.keys(input_schema.properties!)).not.toEqual(expect.arrayContaining([expect.stringMatching(/family|member|visited|wishlist/)]));
  });
  it("finds the same in the smaller copy", async () => {
    const small = `${inject("factsPath")}.small`;
    writeHelperFacts(inject("factsPath"), small);
    const copy = openFacts(small);
    const park = all("SELECT park_id FROM park_species WHERE presence = 'present' LIMIT 1")[0].park_id;
    for (const [tool, input] of [
      ["find_campgrounds", { month: 7 }], ["find_campsites", { park: "Sequoia", month: 7 }], ["find_things_to_do", { park: "Sequoia" }], ["search_species", { park }], ["search_species", { name: "bear" }], ["find_parks", { count_species: "all", sort: "species", order: "desc" }],
      ["park_details", { park: "Sequoia", sections: ["description", "fees", "activities", "months", "campgrounds", "trails", "stamp_places", "alerts", "wildlife_summary"] }],
    ] as const) expect(await run(tool, input, copy)).toEqual(await run(tool, input));
    copy.close();
  });
  it("sorts parks by how many kinds they list, and those without a list come last", async () => {
    for (const order of ["asc", "desc"]) {
      const { parks, notes } = await run("find_parks", { count_species: "all", sort: "species", order, limit: 64 });
      const counts = parks.map((park: any) => park.species_recorded);
      const known = counts.filter((n: number | null) => n !== null);
      expect(counts.slice(0, known.length)).toEqual(known.toSorted((a: number, b: number) => (order === "asc" ? a - b : b - a)));
      expect(notes.join()).toContain("looked much harder");
    }
    expect(await run("find_parks", { sort: "species" })).toBe("Sorting by species needs count_species.");
  });
});

const all = (sql: string) => facts.prepare(sql).all() as any[];
describe("what is shown with an answer", () => {
  it("looks up a living thing, a park and a thing to do", () => {
    const { species_id } = all("SELECT species_id FROM park_species WHERE presence = 'present' LIMIT 1")[0];
    expect(askedSpecies(facts, species_id)).toMatchObject({ id: species_id, parks: expect.arrayContaining([expect.any(String)]) });
    expect(askedPark(facts, "sequ")).toMatchObject({ id: "sequ", name: "Sequoia National Park", states: ["CA"] });
    const { thing_id } = all("SELECT thing_id FROM thing_to_do LIMIT 1")[0];
    expect(askedThing(facts, thing_id)).toMatchObject({ id: thing_id, url: expect.stringMatching(/^https:/), park: expect.any(String) });
  });
  it("knows nothing about what is not there", () => {
    expect([askedSpecies(facts, "x"), askedPark(facts, "x"), askedThing(facts, "x")]).toEqual([null, null, null]);
  });
});

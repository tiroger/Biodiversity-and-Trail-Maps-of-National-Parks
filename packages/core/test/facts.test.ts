import { inject, describe, expect, it } from "vitest";

import { openFacts } from "../src/facts/database.ts";
import { summarise, toProfile } from "../src/facts/nps.ts";
import { parseSpecies, repairShift, speciesId } from "../src/facts/species.ts";

const db = openFacts(inject("factsPath"));
const get = (sql: string) => db.prepare(sql).get() as Record<string, unknown>;

describe("park facts", () => {
  it("has 64 parks, with Sequoia and Kings Canyon separate", () => {
    expect(get("SELECT count(*) n FROM park").n).toBe(64);
    expect(get("SELECT count(*) n FROM park WHERE nps_api_code = 'seki'").n).toBe(2);
  });
  it("gives every park its own species, unlike the 2019 chart", () => {
    const shared = db.prepare("SELECT park_id, count(*) n FROM park_species WHERE park_id IN ('grca', 'grte') GROUP BY park_id").all() as { n: number }[];
    expect(shared).toHaveLength(2);
    const source = "SELECT count(*) n FROM park_species JOIN species USING (species_id) WHERE park_id = 'grca' AND scientific_name = 'Gymnogyps californianus'";
    expect(get(source).n).toBe(1);
    expect(get(source.replace("grca", "grte")).n).toBe(0);
  });
  it("cannot be changed at runtime", () => {
    expect(() => db.exec("DELETE FROM park")).toThrow(/readonly/);
  });
});

describe("species import", () => {
  const row = (...cells: string[]) => [...cells, ...Array(14 - cells.length).fill("")];
  it("puts a shifted common name back", () => {
    const { cells, repaired } = repairShift(row("BISC-1", "Biscayne National Park", "Mammal", "Sirenia", "Trichechidae", "Trichechus manatus", "Manatee", " Manati", "Approved", "Present", "Native", "Rare", "", "Endangered"));
    expect(repaired).toBe(true);
    expect(cells.slice(5, 13)).toEqual(["Trichechus manatus", "Manatee, Manati", "Approved", "Present", "Native", "Rare", "", "Endangered"]);
  });
  it("rejoins a split scientific name", () => {
    expect(repairShift(row("ROMO-1", "Rocky Mountain National Park", "Fungi", "Trichiales", "Trichiaceae", "Trichia ", "varia", "None", "In Review", "Present")).cells.slice(5, 9))
      .toEqual(["Trichia varia", "", "In Review", "Present"]);
  });
  it("stops on a layout or value it does not know", () => {
    expect(() => repairShift(row("X-1", "Park", "Bird", "", "", "A b", "C", "?", "?"))).toThrow("X-1");
    const header = "a,b,c,d,e,f,g,h,i,j,k,l,m,";
    expect(() => parseSpecies(`${header}\nX-2,Park,Bird,,,A b,C,Approved,Maybe,Native,,,,`)).toThrow('X-2: unexpected occurrence "Maybe"');
  });
  it("makes one ID from spelling variants", () => {
    expect(speciesId("Populus X intercurrens")).toBe(speciesId("Populus x intercurrens"));
  });
});

describe("NPS import", () => {
  const park = { parkCode: "test", url: "https://example.com", description: "One. Two.", weatherInfo: "", activities: [], images: [] };
  it("does not treat a missing reservation line as 'no reservation needed'", () => {
    expect(toProfile({ ...park, entranceFees: [] })).toMatchObject({ reservationRequired: "unknown", vehicleFeeUsd: null });
  });
  it("rejects a fee it cannot read", () => {
    expect(() => toProfile({ ...park, entranceFees: [{ cost: "", title: "Entrance - Private Vehicle", description: "" }] })).toThrow("bad fee");
  });
  it("summarises in whole sentences", () => {
    expect(summarise(`First. ${"Long words ".repeat(40)}end.`)).toBe("First.");
  });
});

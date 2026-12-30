import { inject, describe, expect, it } from "vitest";

import { openFacts } from "../src/facts/database.ts";
import { durationMinutes, openMonths, summarise, toProfile, yesNo } from "../src/facts/nps.ts";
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
    expect(toProfile({ ...park, entranceFees: [] })).toMatchObject({ timedEntry: "unknown", vehicleFeeUsd: null });
  });
  it("rejects a fee it cannot read", () => {
    expect(() => toProfile({ ...park, entranceFees: [{ cost: "", title: "Entrance - Private Vehicle", description: "" }] })).toThrow("bad fee");
  });
  it("says a reservation covers the whole park only when NPS does", () => {
    const line = (where: string) => ({ ...park, entranceFees: [{ cost: "2.00", title: `Timed Entry Reservation - ${where}`, description: "" }] });
    expect(toProfile(line("Park")).timedEntry).toBe("whole_park");
    expect(toProfile(line("Location")).timedEntry).toBe("some_places");
  });
  it("marks photos by outside photographers", () => {
    const image = { url: "https://example.com/a.jpg", title: "", altText: "", caption: "" };
    const { images } = toProfile({ ...park, entranceFees: [], images: [{ ...image, credit: "NPS / A. Ranger" }, { ...image, credit: "A. Friend" }, { ...image, credit: "" }] });
    expect(images.map((entry) => entry.npsPhoto)).toEqual([true, false, false]);
  });
  it("puts shared campgrounds in one park and shared alerts in both", () => {
    const parkOf = db.prepare("SELECT park_id FROM campground WHERE name = ?");
    expect(parkOf.get("Lodgepole Campground")).toEqual({ park_id: "sequ" });
    expect(parkOf.get("Azalea Campground")).toEqual({ park_id: "kica" });
    expect(get("SELECT count(*) n, count(DISTINCT alert_id) alerts FROM alert")).toEqual({ n: 2, alerts: 1 });
  });
  it("reads an unlisted amenity as unknown", () => {
    expect([[], ["Yes - seasonal"], ["No water"], ["Water", " but not potable"], ["None"], ["Hot - Seasonal"]].map(yesNo))
      .toEqual(["unknown", "yes", "no", "no", "no", "yes"]);
  });
  it("reads activity lengths", () => {
    expect(["1-2 Hours", "45-90 Minutes", "1 Day", "", undefined].map(durationMinutes)).toEqual([[60, 120], [45, 90], [1440, 1440], null, null]);
  });
  it("summarises in whole sentences", () => {
    expect(summarise(`First. ${"Long words ".repeat(40)}end.`)).toBe("First.");
  });
});

describe("campground months", () => {
  const week = (hours: string) => Object.fromEntries(["monday", "tuesday", "sunday"].map((day) => [day, hours]));
  const months = (usual: string, exceptions: [name: string, start: string, end: string, hours: string | null][], description = "") =>
    openMonths({ operatingHours: [{ description, standardHours: week(usual),
      exceptions: exceptions.map(([name, startDate, endDate, hours]) => ({ name, startDate, endDate, exceptionHours: hours ? week(hours) : {} })) }] });

  it("repeats a dated winter closure every year", () => {
    expect(months("All Day", [["Winter Closure", "2026-11-16", "2027-03-31", "Closed"]]))
      .toEqual(["closed", "closed", "closed", ...Array(7).fill("open"), "part", "closed"]);
  });
  it("opens a usually closed campground for its season", () => {
    expect(months("Closed", [["Summer", "2027-06-01", "2027-08-31", "All Day"]]).indexOf("open")).toBe(5);
  });
  it("does not turn a flood into a yearly closure", () => {
    expect(new Set(months("All Day", [["CLOSED for flooding", "2026-12-01", "2026-12-31", "Closed"]]))).toEqual(new Set(["open", "unknown"]));
  });
  it("does not guess when only the text mentions a season", () => {
    expect(new Set(months("All Day", [], "Closed in winter."))).toEqual(new Set(["unknown"]));
    expect(new Set(months("Closed", []))).toEqual(new Set(["unknown"]));
    expect(new Set(openMonths({ operatingHours: [] }))).toEqual(new Set(["unknown"]));
  });
});

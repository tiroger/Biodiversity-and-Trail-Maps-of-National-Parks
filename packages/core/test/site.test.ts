import { inject, describe, expect, it } from "vitest";

import { joinOutlines, outlineDetail } from "../src/facts/boundaries.ts";
import { openFacts } from "../src/facts/open.ts";
import { parkCamping, parkCards, parkPage } from "../src/facts/site.ts";

const db = openFacts(inject("factsPath"));
const cards = parkCards(db);
const card = (id: string) => cards.find((park) => park.id === id)!;

describe("site pages", () => {
  it("has a card for every park, with or without NPS data", () => {
    expect(cards).toHaveLength(64);
    expect(card("yell").states.toSorted()).toEqual(["ID", "MT", "WY"]);
    expect(card("acad").photo!.credit).toMatch(/NPS/);
    expect(card("chis").photo!.credit).toBe("NPS / Derek Lohuis");
    expect(card("jeff")).toMatchObject({ has_tree: false, photo: null, camping: null });
    for (const park of cards) expect(() => parkPage(db, park)).not.toThrow();
  });
  it("shows campground months in calendar order", () => {
    const [lodgepole] = parkPage(db, card("sequ")).campgrounds;
    expect(lodgepole!.months).toEqual(["closed", "closed", "closed", "closed", "part", "open", "open", "open", "open", "open", "part", "closed"]);
  });
  it("counts species by the branches children see", () => {
    const { wildlife } = parkPage(db, card("yell"));
    expect(wildlife.find((entry) => entry.group === "mammals")!.species).toBe(66);
  });
  it("lets one open campground answer for the park, and never hides an unknown", () => {
    const year = (status: "open" | "part" | "closed" | "unknown") => Array(12).fill(status);
    expect(parkCamping([year("closed"), year("open")])![0]).toBe("open");
    expect(parkCamping([year("closed"), year("unknown")])![0]).toBe("unknown");
    expect(parkCamping([])).toBeNull();
  });
});

describe("park outlines", () => {
  it("joins a park and its preserve", () => {
    const square = [[[0, 0], [0, 1], [1, 1], [0, 0]]];
    expect(joinOutlines([{ geometry: { type: "Polygon", coordinates: square } }, { geometry: { type: "MultiPolygon", coordinates: [square, square] } }, { geometry: null }]).coordinates).toHaveLength(3);
  });
  it("draws small parks in more detail", () => {
    expect(outlineDetail(91)).toBeLessThan(outlineDetail(8_000_000) / 100);
  });
});

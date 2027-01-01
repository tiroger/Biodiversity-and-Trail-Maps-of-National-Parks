import { inject, expect, it } from "vitest";

import { openFacts } from "../src/facts/database.ts";
import { allLife, lifeParks, parkLife, readParks } from "../src/facts/life.ts";

const db = openFacts(inject("factsPath"));
const parks = lifeParks(db);

it("covers the 63 parks that have a species list", () => {
  expect(parks).toHaveLength(63);
});

it("offers only photos that are free to use, each with a credit", () => {
  const photos = parks.flatMap((park) => park.photos);
  expect(photos.length).toBeGreaterThan(0);
  expect(photos.every((photo) => /NPS|National Park Service|NOAA/.test(photo.credit) && photo.alt)).toBe(true);
});

it("lists every present species once, each including this park", () => {
  const yellowstone = parks.findIndex((park) => park.id === "yell");
  const life = parkLife(db, parks, "yell");
  expect(life).toHaveLength(parks[yellowstone]!.species);
  expect(new Set(life.map((species) => species.id)).size).toBe(life.length);
  expect(life.every((species) => species.parks.includes(yellowstone))).toBe(true);
});

it("does not call grizzlies unique to a park that files them under another scientific name", () => {
  const bears = ["glac", "dena"].map((id) => parkLife(db, parks, id).find((species) => species.common === "Grizzly Bear")!);
  expect(bears[0]!.id).not.toBe(bears[1]!.id);
  expect(bears[0]!.parks).toEqual(bears[1]!.parks);
});

it("puts every kind in every park on the great tree, once", () => {
  const all = allLife(db, parks);
  const kinds = all.groups.flatMap(([, orders]) => orders.flatMap(([, families]) => families.map(([, n]) => n))).reduce((a, b) => a + b, 0);
  const lists = readParks(all.parks);
  expect(lists).toHaveLength(kinds);
  expect(lists.every((list) => list.length > 0 && new Set(list).size === list.length)).toBe(true);
  const name = (species: { group: string; common: string | null; scientific: string }) => `${species.group}:${species.common ?? species.scientific}`;
  for (const id of ["yell", "ever", "hale"]) {
    const at = parks.findIndex((park) => park.id === id);
    const own = new Set(parkLife(db, parks, id).map(name)).size;
    const here = lists.filter((list) => list.includes(at)).length;
    // Two categories of one group may share a common name.
    expect(here).toBeGreaterThanOrEqual(own);
    expect(here - own).toBeLessThan(own * 0.01);
  }
});

import { inject, expect, it } from "vitest";

import { openFacts } from "../src/facts/database.ts";
import { lifeParks, parkLife } from "../src/facts/life.ts";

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

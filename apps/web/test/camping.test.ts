import type { CampPlan, Campsite } from "@parks/core/camp";
import { DAYS_AHEAD } from "@parks/core/campsites";
import { describe, expect, it } from "vitest";

import { aheadName, bestOf, chanceOf, choicesAt, daysAt, farthest, goneBy, lightsOf, placeOf } from "../lib/camping";

const site = (id: string, ahead: number | null, more: Partial<Campsite> = {}): Campsite => ({
  id, name: id, loop: null, kind: "any", at: [0, 0], people: 6, vehicle: 20, shade: "unknown", electric: "no", campfire: "yes", pets: "yes", accessible: false, reservable: true, photo: null,
  months: { 7: [31, ahead === null ? 10 : 31, ahead, 0] }, ...more,
});
/** Half are gone three months ahead, and three quarters on the day. */
const gone = DAYS_AHEAD.map((days) => (days > 90 ? 0 : days > 0 ? 50 : 75));
const plan: CampPlan = { id: "c", months: { 7: { taken: 75, half: 90, again: 20, late: 30, gone } }, sites: [site("easy", null), site("early", 90), site("late", 2, { shade: "yes" }), site("middle", 60), site("shut", 5, { months: {} })] };

describe("a campground last year", () => {
  it("lights as many tents as there were nights taken, the hardest to get first", () => {
    const lights = lightsOf(plan, 7);
    expect([...lights.keys()]).toEqual(["early", "middle", "late", "easy"]);
    for (const days of [200, 89, 30, 1, 0]) expect([...lights.values()].filter((at) => at !== null && at >= days).length).toBe(Math.round((goneBy({ gone }, days) / 100) * 4));
    expect(lights.get("easy")).toBeNull();
    expect(lightsOf(plan, 1).size).toBe(0);
  });
  it("names the easiest first, and accessible sites only when asked", () => {
    const wide = { ...plan, sites: [...plan.sites, site("ramp", null, { accessible: true })] };
    expect(bestOf(wide, 7, new Set()).map(({ id }) => id)).toEqual(["easy", "late", "middle", "early"]);
    expect(bestOf(wide, 7, new Set(["accessible"])).map(({ id }) => id)).toEqual(["ramp"]);
    expect(bestOf(plan, 7, new Set(["shade"])).map(({ id }) => id)).toEqual(["late"]);
  });
  it("offers only choices that tell sites apart", () => { expect(choicesAt(plan).map(({ id }) => id)).toEqual(["shade"]); });
  it("goes from days to a place on the page and back", () => {
    const far = farthest(plan);
    expect(far).toBe(105);
    expect([placeOf(far, far), placeOf(0, far)]).toEqual([0, 1]);
    for (const days of [0, 3, 30, 100]) expect(daysAt(placeOf(days, far), far)).toBeCloseTo(days);
  });
  it("says it in few words", () => {
    expect([180, 30, 14, 1, 0].map(aheadName)).toEqual(["6 months", "4 weeks", "2 weeks", "1 day", "0 days"]);
    expect([chanceOf(plan.sites[0]!, 7), chanceOf(plan.sites[1]!, 7), chanceOf(plan.sites[4]!, 7)]).toEqual(["Free 21 of 31 nights", "Goes 3 months ahead", null]);
  });
});

import type { Camp, CampPlan, Campsite } from "@parks/core/camp";
import { DAYS_AHEAD } from "@parks/core/campsites";
import { describe, expect, it } from "vitest";

import { adviceOf, aheadName, bestOf, bookBy, chanceOf, choicesAt, daysAt, farthest, goneBy, lightsOf, placeOf } from "../lib/camping";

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

describe("when to book one of the helper's picks", () => {
  const now = new Date(2027, 0, 1);
  const camp = { taken: Array(12).fill(99), half: Array(12).fill(180), open: Array(12).fill("open"), book: "https://www.recreation.gov/camping/campgrounds/1" } as unknown as Camp;
  it("counts back from the next time the month comes", () => {
    expect([bookBy(150, 8, now), bookBy(165, 8, now), bookBy(130, 8, now)]).toEqual(["Book by early March", "Book by mid February", "Book by late March"]);
    expect(bookBy(180, 5, now)).toBeNull();
    expect(bookBy(60, 2, new Date(2027, 5, 1))).toBe("Book by early December");
  });
  it("says what to do, and never that something is free now", () => {
    expect(adviceOf(camp, site("a", 150, { months: { 8: [31, 31, 150, 2] } }), 8, now)).toBe("Book by early March");
    expect(adviceOf(camp, site("a", 180, { months: { 5: [31, 31, 180, 2] } }), 5, now)).toBe("Look for cancellations");
    expect(adviceOf(camp, site("a", 180, { months: { 5: [31, 31, 180, 0] } }), 5, now)).toBe("Goes 6 months ahead");
    expect(adviceOf(camp, site("a", 4), 7, now)).toBe("Goes 4 days ahead");
    expect(adviceOf(camp, null, 8, now)).toBe("Book by early February");
    expect([adviceOf(camp, site("a", 4), 1, now), adviceOf(camp, null, null, now)]).toEqual(["No bookings last year", ""]);
    expect(adviceOf(camp, site("a", null), 7, now)).toBe("Free 21 of 31 nights last year");
    expect(adviceOf({ ...camp, taken: Array(12).fill(26) }, null, 7, now)).toBe("74% free last year");
    expect(adviceOf({ ...camp, taken: Array(12).fill(null), half: Array(12).fill(null), book: null }, null, 7, now)).toBe("First come, first served");
  });
});

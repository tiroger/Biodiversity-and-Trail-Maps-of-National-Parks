import { describe, expect, inject, it } from "vitest";

import { camps, campPlan } from "../src/facts/camp.ts";
import { type Booking, bookingsByMonth, DAYS_AHEAD, facilityOf, fields, halfGone, kindOfSite, lengthen, type RidbSite, shorten, strays, toCampsite } from "../src/facts/campsites.ts";
import { openFacts } from "../src/facts/open.ts";
import { runTool } from "../src/tools/index.ts";

const site = (more: Partial<RidbSite> = {}): RidbSite => ({
  CampsiteID: "1", CampsiteName: "007", Loop: "Loop  B", CampsiteType: "STANDARD NONELECTRIC", TypeOfUse: "Overnight", CampsiteAccessible: false, CampsiteReservable: true, CampsiteLatitude: 37.7, CampsiteLongitude: -119.5, ...more,
});

describe("single campsites", () => {
  it("finds Recreation.gov's number in the address NPS gives", () => {
    expect(facilityOf("https://www.recreation.gov/camping/campgrounds/232447")).toBe("232447");
    expect(facilityOf("https://www.recreation.gov/camping/campgrounds/232447?tab=info")).toBe("232447");
    expect(facilityOf("https://www.reservecalifornia.com/12345678")).toBeNull();
    expect(facilityOf(null)).toBeNull();
  });
  it("keeps only places to sleep", () => {
    expect([["STANDARD NONELECTRIC", "Overnight"], ["TENT ONLY NONELECTRIC", "Overnight"], ["HIKE TO", "Overnight"], ["MANAGEMENT", "Overnight"], ["STANDARD NONELECTRIC", "Day"]].map(([type, use]) => kindOfSite(type!, use!))).toEqual(["any", "tent", "walk_in", null, null]);
  });
  it("reads what a site says, and never turns silence into a no", () => {
    const read = toCampsite(site({ ATTRIBUTES: [{ AttributeName: "Shade", AttributeValue: "Yes" }, { AttributeName: "Max Num of People", AttributeValue: "6" }] }))!;
    expect(read).toMatchObject({ name: "7", loop: "Loop B", at: [-119.5, 37.7], shade: "yes", pets: "unknown", campfire: "unknown", electric: "no", people: 6, vehicle_ft: null, photo: null });
    expect(lengthen(JSON.parse(JSON.stringify(shorten(read))))).toEqual(read);
    expect(toCampsite(site({ CampsiteLatitude: 0, CampsiteLongitude: 0 }))!.at).toBeNull();
  });
  it("shows the tent's place, and not its parking", () => {
    const image = (Title: string) => ({ MediaType: "Image", URL: `https://cdn.recreation.gov/public/${Title}.webp`, Credits: " NPS ", IsPrimary: false, IsPreview: false, Title });
    expect(toCampsite(site({ ENTITYMEDIA: [image("Parking Pad"), image("Campsite")] }))!.photo).toEqual(["Campsite.webp", "NPS"]);
  });
  it("does not trust a position far from all the others", () => {
    const near = Array.from({ length: 6 }, (_, i) => ({ id: `${i}`, at: [-119.5 + i / 1000, 37.7] as [number, number] }));
    expect([...strays([...near, { id: "far", at: [-100, 37.7] }, { id: "none", at: null }])]).toEqual(["far"]);
  });
  it("takes a line apart", () => {
    expect(fields('"a","b ""c"", d",,e,')).toEqual(["a", 'b "c", d', "", "e", ""]);
  });
});

describe("last year's bookings", () => {
  const stay = (who: string, first: number, nights: number, ahead: number): Booking => ({ site: who, first, nights, ordered: first - ahead });
  const month = () => 7;
  it("counts a night once, and notices when it was booked again", () => {
    const { sites, months } = bookingsByMonth([stay("a", 100, 2, 180), stay("a", 101, 1, 3), stay("b", 100, 1, 10)], month);
    expect(sites.get("a")).toEqual({ 7: [2, 2, 181, 1] });
    expect(months[7]).toMatchObject({ open: 3, taken: 3, again: 33, late: 33 });
    expect(months[7]!.gone[DAYS_AHEAD.indexOf(180)]).toBe(67);
    expect(months[7]!.gone.at(-1)).toBe(100);
  });
  it("counts the nights between as free, but not a closed season", () => {
    const { sites } = bookingsByMonth([stay("a", 100, 1, 5), stay("a", 104, 1, 5), stay("a", 200, 1, 5), stay("b", 100, 5, 5)], month);
    expect(sites.get("a")).toEqual({ 7: [6, 3, 5, 0] });
  });
  it("leaves out a place that many share", () => {
    expect(bookingsByMonth(Array.from({ length: 9 }, () => stay("shared", 100, 1, 2)), month).sites.size).toBe(0);
  });
  it("knows when half were gone", () => {
    expect(halfGone(DAYS_AHEAD.map((days) => (days <= 90 ? 60 : 10)))).toBe(90);
    expect(halfGone(DAYS_AHEAD.map(() => 20))).toBeNull();
  });
});

describe("campsites in the facts", () => {
  const db = openFacts(inject("factsPath"));
  const lodgepole = camps(db).find(({ name }) => name === "Lodgepole Campground")!;
  it("joins them to the campground NPS describes", () => {
    expect(lodgepole).toMatchObject({ park_id: "sequ", plots: true });
    const plan = campPlan(db, lodgepole.id);
    expect(plan.sites.length).toBeGreaterThan(150);
    for (const [name, booked] of Object.entries(plan.months)) {
      expect(booked.gone).toHaveLength(DAYS_AHEAD.length);
      expect(booked.gone).toEqual(booked.gone.toSorted((a, b) => a - b));
      expect(lodgepole.taken[Number(name) - 1]).toBe(booked.taken);
    }
  });
  const ask = async (input: object): Promise<any> => { const outcome = await runTool("find_campsites", { park: "Sequoia", month: 7, ...input }, { facts: db, family: [] } as any); return outcome.ok ? outcome.result : outcome.error; };
  it("lets Claude find sites that fit, the best chances first, without promising any is free", async () => {
    const { campgrounds: [found], notes, sources } = await ask({ camping_in: "rv", vehicle_ft: 24, people: 6, limit: 20 });
    expect(found.sites.length).toBeGreaterThan(3);
    for (const entry of found.sites) { expect(entry.vehicle_ft).toBeGreaterThanOrEqual(24); expect(entry.book).toMatch(/^https:\/\/www\.recreation\.gov\/camping\/campsites\/\d+$/); }
    const chances = found.sites.map((entry: any) => entry.usually_booked_days_ahead ?? -1);
    expect(chances).toEqual(chances.toSorted((a: number, b: number) => a - b));
    expect(notes[0]).toMatch(/not which sites are free now/);
    expect(sources.map((source: any) => source.source_id)).toContain("recreation-gov");
  });
  it("keeps accessible sites for those who need them", async () => {
    const ids = (result: any): string[] => result.campgrounds.flatMap((entry: any) => entry.sites.map((one: any) => one.site_id));
    const accessible = new Set(campPlan(db, lodgepole.id).sites.filter((entry) => entry.accessible).map(({ id }) => id));
    expect(ids(await ask({ limit: 20 })).filter((id) => accessible.has(id))).toEqual([]);
    expect(ids(await ask({ accessible: true, limit: 20 })).every((id) => accessible.has(id))).toBe(true);
  });
  it("says so when a campground is not there", async () => { expect(await ask({ campground: "Nowhere" })).toMatch(/no campground called/); });
});

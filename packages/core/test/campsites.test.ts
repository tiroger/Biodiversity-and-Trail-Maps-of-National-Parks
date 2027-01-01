import { describe, expect, inject, it } from "vitest";

import { writeCampFacts } from "../src/facts/camp-facts.ts";
import { camps, campPlan } from "../src/facts/camp.ts";
import { type Booking, bookingsByMonth, type CampsiteCut, type CampsiteSnapshot, checkCampsites, DAYS_AHEAD, facilityOf, fields, halfGone, isCounted, keepBookings, kindOfSite, lengthen, readName, type RidbSite, shorten, strays, toCampsite } from "../src/facts/campsites.ts";
import { latestCampsites } from "../src/facts/database.ts";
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
  it("offers no tent a place where tents are not allowed", () => {
    expect(readName("13 (Hard sided only)", "any")).toEqual({ name: "13", kind: "rv", ours: true });
    expect(readName("B87 (TENTS ONLY)", "any")).toEqual({ name: "B87", kind: "tent", ours: true });
    expect(readName("B066-ADA (Admin)", "tent")).toEqual({ name: "B066-ADA", kind: "tent", ours: false });
    expect(["Tower Fall site #03", "Houchin Ferry Site 11", "Group Site 2", "A017", "GRP1 (Group)", "Tent Site"].map((name) => readName(name, "any").name)).toEqual(["3", "11", "Group Site 2", "A017", "GRP1 (Group)", "Tent Site"]);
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

describe("the weekly update", () => {
  const cut = (id: string, booked = false): CampsiteCut => lengthen({ id, name: id, kind: "any", months: booked ? { 7: [31, 20, 60, 2] } : {} });
  const month = { 7: { open: 31, taken: 20, gone: [], again: 10, late: 5 } };
  const file = { year: 2025, changed: "Wed, 20 May 2026 15:38:01 GMT" };
  const last: CampsiteSnapshot = {
    fetched_on: "2026-12-01", nights: ["2024-10-01", "2025-09-30"], bookings: { ...file, count: 9, campgrounds: ["10", "20"] },
    campgrounds: { 10: { name: "Pines", months: month, sites: [cut("a", true), cut("b", true)] }, 20: { name: "Lake", months: month, sites: [cut("c", true)] } },
  };
  const fresh = (campgrounds: Record<string, string[]>) => keepBookings(last, { fetched_on: "2026-12-08", campgrounds: Object.fromEntries(Object.entries(campgrounds).map(([id, sites]) => [id, { name: "New name", months: {}, sites: sites.map((site) => cut(site)) }])) });

  it("takes the new details and keeps last year's bookings", () => {
    const now = fresh({ 10: ["a", "new"], 20: ["c"] });
    expect(now).toMatchObject({ fetched_on: "2026-12-08", nights: last.nights, bookings: last.bookings });
    expect(now.campgrounds[10]).toMatchObject({ name: "New name", months: month });
    expect(now.campgrounds[10]!.sites.map(({ id, months }) => [id, Object.keys(months).length])).toEqual([["a", 1], ["new", 0]]);
    expect(isCounted(now, file)).toBe(true);
  });
  it("counts again for a new year, a corrected file or a new campground", () => {
    const same = fresh({ 10: ["a"], 20: ["c"] });
    expect(isCounted(same, { ...file, year: 2026 })).toBe(false);
    expect(isCounted(same, { ...file, changed: "Mon, 01 Jun 2026 00:00:00 GMT" })).toBe(false);
    expect(isCounted(fresh({ 10: ["a"], 20: ["c"], 30: ["d"] }), file)).toBe(false);
  });
  it("counts a campground again that was away for a week", () => {
    const without = fresh({ 10: ["a"] });
    expect(isCounted(without, file)).toBe(true);
    expect(isCounted(keepBookings(without, { fetched_on: "2026-12-15", campgrounds: last.campgrounds }), file)).toBe(false);
  });
  it("refuses half a download", () => {
    expect(() => checkCampsites(last, fresh({ 10: ["a"] }))).toThrow(/Last time there were 2 with 3/);
    expect(() => checkCampsites(last, fresh({ 10: ["a"], 20: ["c"] }))).not.toThrow();
  });
  it("uses the newer of the download and the copy in the repository", () => {
    const copy = latestCampsites();
    expect(latestCampsites({ ...last, fetched_on: "2020-01-01" }).fetched_on).toBe(copy.fetched_on);
    expect(latestCampsites({ ...last, fetched_on: "2999-01-01" }).fetched_on).toBe("2999-01-01");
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

describe("campgrounds to compare", () => {
  const facts = openFacts(inject("factsPath"));
  const ask = async (input: object): Promise<any> => { const outcome = await runTool("find_campgrounds", { month: 7, ...input }, { facts, family: [] } as any); return outcome.ok ? outcome.result : outcome.error; };
  const names = (result: any): string[] => result.campgrounds.map((entry: any) => entry.campground);
  it("puts last year's emptiest first, and unknown last", async () => {
    const { campgrounds } = await ask({ limit: 20 });
    const booked = campgrounds.map((entry: any) => entry.percent_booked);
    expect(booked).toEqual(booked.toSorted((a: number | null, b: number | null) => (a ?? 999) - (b ?? 999)));
    expect(booked).toContain(null);
  });
  it("leaves out what is closed, or has no site that fits", async () => {
    expect(names(await ask({ month: 1, limit: 20 }))).not.toContain("Pines Camp");
    const bookable = names(await ask({ bookable: true }));
    expect(bookable).toContain("Lodgepole Campground");
    expect(bookable).not.toContain("Pines Camp"); // It has no sites of its own in the list.
    expect(names(await ask({ bookable: false }))).toContain("Pines Camp");
    expect(names(await ask({ electric: true }))).toEqual([]);
    expect(names(await ask({ camping_in: "cabin" }))).toEqual([]);
  });
  it("measures from a place, and only when there is one", async () => {
    const near = { latitude: 39.74, longitude: -104.99 };
    const { campgrounds } = await ask({ near, max_miles: 250, sort: "distance" });
    expect(campgrounds.map((entry: any) => entry.campground)).toEqual(["Pines Camp", "Piñon Flats Campground", "Dunes Camp", "South Camp"]);
    expect(campgrounds.map((entry: any) => entry.straight_line_miles).every((miles: number, i: number, all: number[]) => miles <= 250 && (!i || miles >= all[i - 1]!))).toBe(true);
    expect(await ask({ max_miles: 50 })).toBe("Give near to measure distance.");
  });
  it("finds the same in the camp helper's small copy of the facts, which has no wildlife", async () => {
    const small = `${inject("factsPath")}.small`;
    writeCampFacts(inject("factsPath"), small);
    const copy = openFacts(small);
    const both = async (tool: string, input: object) => Promise.all([facts, copy].map((db) => runTool(tool, input, { facts: db, family: [] } as any)));
    for (const [tool, input] of [["find_campgrounds", { month: 7 }], ["find_campsites", { park: "Sequoia", month: 7 }], ["park_details", { park: "Sequoia", sections: ["description", "fees", "activities", "months", "campgrounds", "trails", "stamp_places", "alerts"] }]] as const) {
      const [whole, part] = await both(tool, input);
      expect(whole!.ok).toBe(true);
      expect(part).toEqual(whole);
    }
    expect(copy.prepare("SELECT count(*) n FROM species").get()).toEqual({ n: 0 });
    copy.close();
  });
});

it("names the campgrounds where nothing fits, so nobody takes the others for all there are", async () => {
  const outcome = await runTool("find_campsites", { park: "Sequoia", month: 7, camping_in: "cabin" }, { facts: openFacts(inject("factsPath")), family: [] } as any);
  expect(outcome).toMatchObject({ ok: true, result: { campgrounds: [], notes: expect.arrayContaining([expect.stringContaining("none that fits what was asked: Lodgepole Campground.")]) } });
});

it("gives the campground's own words, which can hold its rules", async () => {
  const outcome = (await runTool("find_campsites", { park: "Sequoia", month: 7 }, { facts: openFacts(inject("factsPath")), family: [] } as any)) as any;
  expect(outcome.result.campgrounds[0].about.length).toBeGreaterThan(20);
});

it("says which parks are mild in winter, and only then", async () => {
  const ask = async (month: number) => ((await runTool("find_campgrounds", { month }, { facts: openFacts(inject("factsPath")), family: [] } as any)) as any).result;
  const winter = await ask(1);
  expect(winter.campgrounds.length).toBeGreaterThan(0);
  expect(winter.campgrounds.every((camp: any) => typeof camp.mild_in_winter === "boolean")).toBe(true);
  expect(winter.notes).toContain("Nights are cold in winter in every park without mild_in_winter.");
  expect((await ask(7)).campgrounds[0]).not.toHaveProperty("mild_in_winter");
});

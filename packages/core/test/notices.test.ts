import { describe, expect, it } from "vitest";

import { liveNotices } from "../src/facts/notices.ts";
import { checkNothingVanished, type NpsAlert, type NpsSnapshot } from "../src/facts/nps.ts";

const alert = (id: string, parkCode: string, category: string, title: string): NpsAlert => ({ id, parkCode, category, title, description: "", url: "", lastIndexedDate: "" });

describe("live notices", () => {
  it("puts dangers and closures first, and says when a park has none", () => {
    const { checked_at, parks } = liveNotices(["seki", "zion"], [
      alert("A", "seki", "Information", "Shuttle"), alert("B", "seki", "Park Closure", "Road"), alert("C", "seki", "Danger", "Ice"), alert("D", "abli", "Danger", "Elsewhere"),
    ], new Date("2027-01-02T03:04:05Z"));
    expect(checked_at).toBe("2027-01-02T03:04:05.000Z");
    expect(parks.seki!.map(({ alert_id, url }) => [alert_id, url])).toEqual([["c", null], ["b", null], ["a", null]]);
    expect(parks.zion).toEqual([]);
    expect(Object.keys(parks)).toEqual(["seki", "zion"]);
  });
});

describe("a daily download", () => {
  const snapshot = (camps: number, alerts: number) => ({ parks: [1], campgrounds: Array(camps), thingstodo: [1], alerts: Array(alerts) }) as unknown as NpsSnapshot;
  it("is refused when half of something has vanished", () => {
    expect(() => checkNothingVanished(snapshot(10, 5), snapshot(4, 5))).toThrow("4 campgrounds. Last time there were 10");
  });
  it("is accepted when things changed a little, or notices ended", () => {
    expect(() => checkNothingVanished(snapshot(10, 5), snapshot(8, 0))).not.toThrow();
  });
});

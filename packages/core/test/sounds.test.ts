import { existsSync, readFileSync } from "node:fs";

import { parse } from "csv-parse/sync";
import { describe, expect, it } from "vitest";

import { stampPlaces } from "../src/facts/nps.ts";
import { gain, levels, LEVELS, liveliest, type SoundCut, trimmed } from "../src/facts/sounds.ts";

const RATE = 24_000;
/** A quiet hiss, with a 3,000 Hz whistle in the given seconds. */
function recording(seconds: number, whistles: [from: number, to: number][]): Float32Array {
  let seed = 1;
  return Float32Array.from({ length: seconds * RATE }, (_, i) => {
    seed = (seed * 16807) % 2147483647;
    const t = i / RATE;
    return (seed / 2147483647 - 0.5) * 0.004 + (whistles.some(([from, to]) => t >= from && t < to) ? Math.sin(t * 3000 * 2 * Math.PI) * 0.2 : 0);
  });
}

describe("cutting recordings", () => {
  it("starts where the animal is heard", () => {
    const from = liveliest(recording(40, [[28, 29], [30, 31], [32, 33]]), RATE, 8);
    expect(from).toBeGreaterThan(24.9);
    expect(from).toBeLessThan(28.1);
  });
  it("leaves out the quiet before and after", () => {
    const { start, end } = trimmed(recording(12, [[3, 4], [5, 6]]), RATE);
    expect(start).toBeGreaterThan(2.3);
    expect(start).toBeLessThan(3);
    expect(end).toBeGreaterThan(5.9);
    expect(end).toBeLessThan(7);
  });
  it("makes quiet recordings louder, and says how loud each moment is", () => {
    const loud = recording(2, [[1, 2]]);
    expect(gain(loud.map((value) => value / 10), RATE) / gain(loud, RATE)).toBeCloseTo(10, 0);
    const text = levels(loud, RATE);
    expect(text).toMatch(/^[0-9]+$/);
    expect(text.length).toBe(2 * LEVELS);
    expect(Number(text[LEVELS + 5])).toBeGreaterThan(Number(text[5]));
  });
});

describe("the list of sounds", () => {
  const root = new URL("../../../", import.meta.url);
  const rows = parse(readFileSync(new URL("data/source/sounds.csv", root)), { columns: true }) as Record<string, string>[];
  const cuts = JSON.parse(readFileSync(new URL("data/source/sounds.json", root), "utf8")) as Record<string, SoundCut>;
  it("has a recording, a drawing and a credit for each, all from NPS", () => {
    expect(Object.keys(cuts).toSorted()).toEqual(rows.map((row) => row.name).toSorted());
    for (const { name, credit, page_url, audio_url } of rows) {
      for (const kind of ["mp3", "png"]) expect(existsSync(new URL(`apps/web/public/sounds/${name}.${kind}`, root)), `${name}.${kind}`).toBe(true);
      expect(credit).toMatch(/NPS|National Park Service|J\. Job|Jacob Job/);
      for (const url of [page_url, audio_url]) expect(new URL(url!).hostname).toMatch(/(^|\.)nps\.gov$/);
      expect(cuts[name!]!.source).toBe(audio_url);
      expect(Math.abs(cuts[name!]!.levels.length / LEVELS - cuts[name!]!.seconds)).toBeLessThan(0.2);
    }
  });
});

describe("stamp places", () => {
  it("lists one place once", () => {
    const at = (id: string, label: string, parkCode = "yell") => ({ id, label, parks: [{ parkCode }] });
    expect(stampPlaces([at("B", "Old Faithful "), at("A", "old faithful"), at("C", "Canyon"), at("D", "Zion", "zion")], "yell")).toEqual([{ place_id: "c", name: "Canyon" }, { place_id: "a", name: "old faithful" }]);
  });
});

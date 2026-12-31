import { describe, expect, it } from "vitest";

import { strongestColor, toOklch } from "../src/facts/colors.ts";

type Rgb = [number, number, number];
const SKY: Rgb = [70, 130, 210];
const ROCK: Rgb = [190, 90, 40];
const GREY: Rgb = [128, 128, 128];
/** A 20 by 20 photo, given the colour of each row. */
const photo = (row: (y: number) => Rgb) => Uint8Array.from(Array.from({ length: 400 }, (_, i) => row(Math.floor(i / 20))).flat());

describe("a park's colour", () => {
  it("measures known colours", () => {
    const red = toOklch(255, 0, 0);
    expect(red.lightness).toBeCloseTo(0.628, 2);
    expect(red.chroma).toBeCloseTo(0.258, 2);
    expect(red.hue).toBeCloseTo(29.2, 0);
    expect(toOklch(...GREY).chroma).toBeLessThan(0.001);
  });

  it("follows the land and not the sky", () => {
    const { hue } = strongestColor(photo((y) => (y < 9 ? SKY : ROCK)), 20, 20);
    expect(Math.abs(hue - toOklch(...ROCK).hue)).toBeLessThan(6);
  });

  it("keeps blue where the photo is water", () => {
    const { hue } = strongestColor(photo((y) => (y < 9 ? GREY : SKY)), 20, 20);
    expect(Math.abs(hue - toOklch(...SKY).hue)).toBeLessThan(6);
  });

  it("always gives a colour", () => {
    for (const color of [strongestColor(photo(() => [0, 0, 0]), 20, 20), strongestColor(photo(() => GREY), 20, 20)]) {
      expect(color.hue).toBeGreaterThanOrEqual(0);
      expect(color.hue).toBeLessThanOrEqual(360);
      expect(color.chroma).toBeLessThan(0.05);
    }
  });
});

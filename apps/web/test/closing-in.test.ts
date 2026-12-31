import { expect, it } from "vitest";

import { closingIn } from "../lib/closing-in";

const shape = { path: "", frame: { x: 100, y: 0, w: 360, h: 420 }, heart: { x: 300, y: 160, room: 90 }, trimmed: false };
const cases = [
  { screen: { w: 1440, h: 900 }, home: { x: 720, y: 96, w: 684, h: 740 } },
  { screen: { w: 390, h: 760 }, home: { x: 16, y: 104, w: 358, h: 260 } },
];
it.each(cases)("closes a park's outline in on %o", ({ screen, home }) => {
  const open = closingIn(shape, screen, home, 0);
  // The circle around the roomiest point reaches past every corner of the screen.
  expect(shape.heart.room * open.scale).toBeGreaterThan(Math.hypot(screen.w, screen.h) / 2);
  expect(open.photo).toEqual({ scale: 1, x: 0, y: 0 });

  const { scale, x, y } = closingIn(shape, screen, home, 1);
  expect(x + 100 * scale).toBeGreaterThanOrEqual(home.x - 0.01);
  expect(x + 460 * scale).toBeLessThanOrEqual(home.x + home.w + 0.01);
  expect(y).toBeGreaterThanOrEqual(home.y - 0.01);
  expect(y + 420 * scale).toBeLessThanOrEqual(home.y + home.h + 0.01);

  for (let t = 0; t <= 1; t += 0.01) {
    const { photo, seen } = closingIn(shape, screen, home, t);
    expect(photo.x).toBeLessThanOrEqual(seen.left + 0.01);
    expect(photo.y).toBeLessThanOrEqual(seen.top + 0.01);
    expect(photo.x + screen.w * photo.scale).toBeGreaterThanOrEqual(seen.right - 0.01);
    expect(photo.y + screen.h * photo.scale).toBeGreaterThanOrEqual(seen.bottom - 0.01);
  }
});

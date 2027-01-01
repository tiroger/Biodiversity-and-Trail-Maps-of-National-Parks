import { expect, it } from "vitest";

import { PAGE, stampShape, stampSlots } from "../lib/layouts";

it("keeps every stamp on its page, and lets each be seen", () => {
  for (let n = 1; n <= 15; n++) {
    const slots = stampSlots(n).map(({ x, y, w }) => ({ x: (x / 100) * PAGE.width, y: (y / 100) * PAGE.height, r: (w / 200) * PAGE.width }));
    expect(slots).toHaveLength(n);
    for (const [i, { x, y, r }] of slots.entries()) {
      expect(Math.min(x, y, PAGE.width - x, PAGE.height - y)).toBeGreaterThan(r);
      for (const other of slots.slice(i + 1)) expect(Math.hypot(x - other.x, y - other.y)).toBeGreaterThan(r * 1.45);
    }
  }
});

it("prints a park's outline without its smallest islands", () => {
  const square = (x: number, y: number, side: number) => [[[x, y], [x + side, y], [x + side, y + side], [x, y + side], [x, y]]];
  expect(stampShape({ coordinates: [square(0, 0, 1), square(0.5, 0.2, 0.01)] })!.match(/M/g)).toHaveLength(1);
  expect(stampShape(null)).toBeNull();
});

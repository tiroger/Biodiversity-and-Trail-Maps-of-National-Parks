import { expect, it } from "vitest";

import { trail, wayOf } from "../lib/trail";

it("goes from park to park in order, and takes another way back", () => {
  expect(wayOf([{ park_id: "a" }, { park_id: "a" }, { park_id: "b" }, { park_id: "a" }])).toEqual(["a", "b", "a"]);
  const path = trail([[0, 0], [100, 0], [0, 0]]);
  expect(path).toBe("M0 0Q50 -16 100 0Q50 -16 0 0");
});

import { expect, it } from "vitest";

import { wayTo } from "../lib/chosen";

it("keeps the chosen park from page to page", () => {
  expect(wayTo("/life", "yose", false, ["npsa"])).toBe("/life/yose");
  expect(wayTo("/album", "yose", false, ["npsa"])).toBe("/album?park=yose");
  expect(wayTo("/camp", "yose", false, ["npsa"])).toBe("/camp?park=yose");
  expect(wayTo("/", "yose", false, ["npsa"])).toBe("/");
});
it("has no tree to go to for a park without a list", () => expect(wayTo("/life", "npsa", false, ["npsa"])).toBe("/life"));
it("starts a page again from that page itself, and chooses nothing by default", () => {
  expect(wayTo("/album", "yose", true, [])).toBe("/album");
  expect(wayTo("/life", null, false, [])).toBe("/life");
});

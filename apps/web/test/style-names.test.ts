import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { expect, it } from "vitest";

const app = path.join(import.meta.dirname, "../app");
const files = readdirSync(app, { recursive: true, encoding: "utf8" }).filter((file) => file.endsWith(".css") && !file.endsWith("motion.css"));

/** Styles stay when the next page opens, so two things with one name would change each other. It once shrank the sign-in window to nothing. */
it("gives every style name one meaning", () => {
  const meanings = new Map<string, Map<string, string>>();
  for (const file of files) {
    const css = readFileSync(path.join(app, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    for (const [, selectors, rules] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) for (const selector of selectors!.split(/,(?![^(]*\))/)) {
      const name = /^\s*\.([a-z][\w-]*)\s*$/.exec(selector)?.[1];
      if (!name) continue;
      const places = meanings.get(name) ?? new Map<string, string>();
      if (!places.has(file)) places.set(file, rules!.trim());
      meanings.set(name, places);
    }
  }
  const twice = [...meanings].filter(([, places]) => new Set(places.values()).size > 1).map(([name, places]) => `.${name} in ${[...places.keys()].join(" and ")}`);
  expect(twice).toEqual([]);
});

/** Words that only say how something is at the moment, such as the chosen park's panel being half open. A style for the word alone would reach them all. */
it("never styles a passing state by itself", () => {
  const passing = ["closed", "peek", "full", "opening", "settled", "near", "on", "lit", "chosen", "been", "want", "dim", "home"];
  const alone = files.flatMap((file) => [...readFileSync(path.join(app, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{/g)].flatMap(([, selectors]) => selectors!.split(",").map((entry) => entry.trim())).filter((entry) => passing.includes(entry.slice(1)) && entry.startsWith(".")));
  expect(alone).toEqual([]);
});

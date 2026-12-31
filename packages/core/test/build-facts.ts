import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

import { buildFacts } from "../src/facts/database.ts";

/**
 * Real parks and small real downloads of species and NPS data, plus invented trails,
 * seasons and four campgrounds. The invented rows test the schema and tools only; they
 * are never part of a real build.
 */
const INVENTED = `
  INSERT INTO source VALUES ('test', 'Invented test data', 'https://example.com', '2026-01-01', NULL);
  INSERT INTO trail VALUES
    ('grsa-creek', 'grsa', 'Creek Walk', 1.2, 60, 'easy', 'yes', 'test'),
    ('romo-lake', 'romo', 'Lake Loop', 0.8, 20, 'easy', 'yes', 'test'),
    ('arch-window', 'arch', 'Window Path', 2.0, 150, 'easy', 'yes', 'test'),
    ('blca-rim', 'blca', 'Inner Rim', 4.5, 1800, 'hard', 'no', 'test');
  INSERT INTO campground VALUES
    ('grsa-dunes', 'grsa', 'Dunes Camp', NULL, NULL, NULL, 80, NULL, NULL, NULL, NULL, 'yes', 'no', 'test'),
    ('romo-pines', 'romo', 'Pines Camp', NULL, NULL, NULL, 50, NULL, NULL, NULL, NULL, 'yes', 'no', 'test'),
    ('arch-rock', 'arch', 'Rock Camp', NULL, NULL, NULL, 50, NULL, NULL, NULL, NULL, 'yes', 'no', 'test'),
    ('blca-south', 'blca', 'South Camp', NULL, NULL, NULL, 40, NULL, NULL, NULL, NULL, 'unknown', 'no', 'test');
  INSERT INTO campground_month
    SELECT c.campground_id, m.value, CASE WHEN c.campground_id = 'romo-pines' AND m.value NOT BETWEEN 6 AND 9 THEN 'closed' ELSE 'open' END
      FROM campground c, json_each('[1,2,3,4,5,6,7,8,9,10,11,12]') m WHERE c.source_id = 'test';
  INSERT INTO park_month VALUES ('arch', 4, 'best', 'Mild days', 'test'), ('grsa', 5, 'good', NULL, 'test'), ('arch', 7, 'poor', 'Heat', 'test');
`;

declare module "vitest" {
  export interface ProvidedContext { factsPath: string }
}

export default function setup({ provide }: { provide: (key: "factsPath", value: string) => void }) {
  const directory = mkdtempSync(join(tmpdir(), "park-facts-"));
  const path = join(directory, "facts.sqlite");
  const fixture = (name: string) => JSON.parse(readFileSync(new URL(`fixtures/${name}.json`, import.meta.url), "utf8"));
  buildFacts(path, fixture("species"), fixture("nps"));
  const db = new DatabaseSync(path);
  db.exec("PRAGMA foreign_keys = ON");
  db.exec(INVENTED);
  db.close();
  provide("factsPath", path);
  return () => rmSync(directory, { recursive: true });
}

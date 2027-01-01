import { inject, expect, it } from "vitest";

import { openFacts } from "../src/facts/database.ts";
import { Visit, recordKey } from "../src/family/records.ts";
import { runTool, toolDefinitions } from "../src/tools/index.ts";
import { family } from "./fixtures/family.ts";

const context = { facts: openFacts(inject("factsPath")), family, model: "test", now: new Date(), newId: () => "d", saveDraft: async () => {} };

it("describes every tool with a closed object schema", () => {
  expect(toolDefinitions.map((tool) => tool.name)).toEqual(["find_parks", "park_details", "find_campgrounds", "find_campsites", "find_things_to_do", "search_species", "family_history", "propose_trip"]);
  for (const tool of toolDefinitions) expect(tool.input_schema).toMatchObject({ type: "object", additionalProperties: false });
});

it("returns mistakes as messages Claude can act on", async () => {
  expect(await runTool("find_parks", { colour: "red" }, context)).toMatchObject({ ok: false });
  expect(await runTool("park_details", { park: "Glacier" }, context)).toMatchObject({ ok: true, result: { park: { park_id: "glac" } } });
  expect(await runTool("park_details", { park: "Canyon" }, context)).toMatchObject({ ok: false, error: expect.stringContaining("matches") });
  expect(await runTool("family_history", { kind: "visit", member: "Nobody" }, context)).toMatchObject({ ok: false, error: expect.stringContaining("Maple") });
});

it("survives search text with FTS syntax in it", async () => {
  expect(await runTool("search_species", { name: 'bear" OR *' }, context)).toMatchObject({ ok: true });
});

it("never returns the home position or login IDs", async () => {
  const outputs = await Promise.all([
    runTool("find_parks", { sort: "distance", limit: 64 }, context),
    ...["visit", "hike", "camp_stay", "sighting"].map((kind) => runTool("family_history", { kind, group_by: "member" }, context)),
  ]);
  const text = JSON.stringify(outputs);
  expect(outputs.every((output) => output.ok)).toBe(true);
  expect(text).not.toMatch(/latitude|longitude|39\.74|104\.99|login/);
});

it("keeps family records well-formed", () => {
  expect(Visit.safeParse({ ...family.find((record) => record.type === "visit"), end_on: "2020-01-01" }).success).toBe(false);
  expect(recordKey("f1", { type: "visit", id: "v1" })).toEqual({ pk: "FAMILY#f1", sk: "visit#v1" });
});

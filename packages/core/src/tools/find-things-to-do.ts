import type { SQLInputValue } from "node:sqlite";
import { z } from "zod";

import { SEASON } from "../vocab.ts";
import { all, defineTool, resolvePark, sourcesFor } from "./shared.ts";

export const findThingsToDo = defineTool({
  name: "find_things_to_do",
  description: "Find hikes, ranger programs and other activities in one park, as published by NPS.",
  input: z.strictObject({
    park: z.string().describe("Park ID or name."),
    activity: z.string().optional().describe("Part of an activity name, e.g. Hiking, Junior Ranger or Wildlife."),
    max_minutes: z.int().positive().optional().describe("Longest time the activity may take."),
    season: z.enum(SEASON).optional(),
    pets: z.boolean().optional().describe("true to require that pets are allowed."),
    limit: z.int().min(1).max(40).default(15),
  }),
  run(input, { facts }) {
    const park = resolvePark(facts, input.park);
    const where = ["tp.park_id = ?"];
    const params: SQLInputValue[] = [park.park_id];
    if (input.activity) { where.push("EXISTS (SELECT 1 FROM thing_tag g WHERE g.thing_id = t.thing_id AND g.kind = 'activity' AND instr(lower(g.value), lower(?)))"); params.push(input.activity); }
    if (input.season) { where.push("EXISTS (SELECT 1 FROM thing_tag g WHERE g.thing_id = t.thing_id AND g.kind = 'season' AND g.value = ?)"); params.push(input.season); }
    if (input.pets) where.push("t.pets_allowed = 'yes'");
    type Row = { minutes_max: number | null; activities: string };
    const rows = all<Row>(facts,
      `SELECT t.thing_id, t.title, t.summary, t.url, t.minutes_min, t.minutes_max, t.pets_allowed, t.reservation_required,
              (SELECT group_concat(value, ', ') FROM thing_tag g WHERE g.thing_id = t.thing_id AND g.kind = 'activity') activities
         FROM thing_to_do t JOIN thing_park tp USING (thing_id) WHERE ${where.join(" AND ")} ORDER BY t.title`, ...params);
    const found = input.max_minutes ? rows.filter((row) => row.minutes_max !== null && row.minutes_max <= input.max_minutes!) : rows;
    const notes: string[] = [];
    const untimed = rows.filter((row) => row.minutes_max === null).length;
    if (input.max_minutes && untimed) notes.push(`${untimed} more matched but NPS gives no length for them.`);
    if (!rows.length) notes.push("NPS lists nothing that matches; that does not mean the park has none.");
    return { park_id: park.park_id, park: park.name, total: found.length, things: found.slice(0, input.limit), notes, sources: sourcesFor(facts, ["nps-api"]) };
  },
});

import { z } from "zod";

import type { RecordOf } from "../family/records.ts";
import { TripPlan } from "../family/records.ts";
import { ToolInputError, all, defineTool, sourcesFor } from "./shared.ts";

const DAY_MS = 86_400_000;

export const proposeTrip = defineTool({
  name: "propose_trip",
  description:
    "Save a trip draft for the family to review. It does not create or change a trip; an adult must accept it. " +
    "Use park, trail and campground IDs returned by other tools, and null when there is none.",
  input: z.strictObject({ plan: TripPlan }),
  async run({ plan }, { facts, model, now, newId, saveDraft }) {
    const problems: string[] = [];
    const span = (Date.parse(plan.end_on) - Date.parse(plan.start_on)) / DAY_MS + 1;
    if (span < 1) problems.push("end_on is before start_on");
    else if (span !== plan.days.length) problems.push(`the dates cover ${span} days but ${plan.days.length} are planned`);
    const sources = new Set<string>();
    const lookup = (table: "park" | "trail" | "campground", id: string) =>
      all<{ park_id: string; source_id: string }>(facts, `SELECT park_id, source_id FROM ${table} WHERE ${table}_id = ?`, id)[0];
    plan.days.forEach((day, index) => {
      const expected = new Date(Date.parse(plan.start_on) + index * DAY_MS).toISOString().slice(0, 10);
      if (day.on !== expected) problems.push(`day ${index + 1} should be ${expected}`);
      if (day.park_id) {
        const park = lookup("park", day.park_id);
        if (park) sources.add(park.source_id);
        else problems.push(`unknown park_id "${day.park_id}"`);
      }
      for (const stop of day.stops) {
        for (const [table, id] of [["trail", stop.trail_id], ["campground", stop.campground_id]] as const) {
          if (!id) continue;
          const place = lookup(table, id);
          if (!place) problems.push(`unknown ${table}_id "${id}"`);
          else if (place.park_id !== day.park_id) problems.push(`${table} "${id}" is not in ${day.park_id ?? "that day's park"}`);
          else sources.add(place.source_id);
        }
      }
    });
    if (problems.length) throw new ToolInputError(`The draft was not saved: ${problems.join("; ")}.`);
    const draft: RecordOf<"ai_draft"> = {
      type: "ai_draft", id: newId(), kind: "trip", content: plan, model, source_ids: [...sources].sort(),
      created_at: now.toISOString(), status: "pending", reviewed_by: null,
    };
    await saveDraft(draft);
    return { draft_id: draft.id, status: "pending", notes: ["Saved as a draft. An adult needs to accept it before it becomes a trip."], sources: sourcesFor(facts, sources) };
  },
});

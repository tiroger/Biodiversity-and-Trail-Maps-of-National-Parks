import { z } from "zod";

import { ofType } from "../family/records.ts";
import { ToolInputError, all, defineTool, resolveMember, resolvePark, sourcesFor } from "./shared.ts";

const KINDS = ["visit", "hike", "camp_stay", "sighting", "stamp", "journal_entry"] as const;

export const familyHistory = defineTool({
  name: "family_history",
  description:
    "Read this family's own visits, hikes, camp stays, sightings, passport stamps or journal entries, with totals already worked out. " +
    "Quote these totals; do not add rows up. group_by gives totals per park, year or member.",
  input: z.strictObject({
    kind: z.enum(KINDS),
    member: z.string().optional().describe("Nickname."),
    park: z.string().optional().describe("Park ID or name."),
    state: z.string().length(2).optional(),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    group_by: z.enum(["park", "year", "member"]).optional(),
    limit: z.int().min(1).max(50).default(20).describe("Records to return, newest first."),
  }),
  run(input, { facts, family }) {
    if (input.from && input.to && input.from > input.to) throw new ToolInputError("from must not be after to.");
    const parks = new Map(all<{ park_id: string; name: string }>(facts, "SELECT park_id, name FROM park").map((park) => [park.park_id, park.name]));
    const member = input.member ? resolveMember(family, input.member) : undefined;
    const parkId = input.park ? resolvePark(facts, input.park).park_id : undefined;
    const inState = input.state && new Set(all<{ park_id: string }>(facts, "SELECT park_id FROM park_state WHERE state = upper(?)", input.state).map((row) => row.park_id));
    const nicknames = new Map(ofType(family, "member").map((person) => [person.id, person.nickname]));

    const records = ofType(family, input.kind).map((record) => ({ record, on: record.type === "visit" ? record.start_on : record.on }))
      .filter(({ record, on }) =>
        (!member || record.member_ids.includes(member.id)) && (!parkId || record.park_id === parkId) &&
        (!inState || inState.has(record.park_id)) && (!input.from || on >= input.from) && (!input.to || on <= input.to))
      .sort((a, b) => b.on.localeCompare(a.on));

    type Entry = (typeof records)[number];
    const totals = (entries: Entry[]) => {
      const result: Record<string, number> = { records: entries.length, parks: new Set(entries.map(({ record }) => record.park_id)).size };
      const hikes = entries.flatMap(({ record }) => (record.type === "hike" ? [record] : []));
      if (input.kind === "hike") {
        result.miles = Math.round(hikes.reduce((sum, hike) => sum + (hike.distance_miles ?? 0), 0) * 10) / 10;
        result.elevation_gain_ft = hikes.reduce((sum, hike) => sum + (hike.elevation_gain_ft ?? 0), 0);
        result.hikes_without_distance = hikes.filter((hike) => hike.distance_miles === null).length;
      }
      if (input.kind === "camp_stay") result.nights = entries.reduce((sum, { record }) => sum + (record.type === "camp_stay" ? record.nights : 0), 0);
      if (input.kind === "sighting") result.species = new Set(entries.flatMap(({ record }) => (record.type === "sighting" ? [record.species_id ?? record.label.toLowerCase()] : []))).size;
      return result;
    };
    const groupsOf = ({ record, on }: Entry): string[] =>
      input.group_by === "park" ? [parks.get(record.park_id) ?? record.park_id]
        : input.group_by === "year" ? [on.slice(0, 4)]
          : record.member_ids.map((id) => nicknames.get(id) ?? id);
    const groups = new Map<string, Entry[]>();
    if (input.group_by) for (const entry of records) for (const key of groupsOf(entry)) groups.set(key, [...(groups.get(key) ?? []), entry]);

    return {
      totals: totals(records),
      ...(input.group_by && { groups: [...groups].map(([key, entries]) => ({ [input.group_by!]: key, ...totals(entries) })) }),
      records: records.slice(0, input.limit).map(({ record }) => {
        const { type: _type, member_ids, park_id, ...rest } = record;
        return { ...rest, park_id, park: parks.get(park_id) ?? park_id, members: member_ids.map((id) => nicknames.get(id) ?? id) };
      }),
      notes: ["Records are the family's own entries."],
      sources: sourcesFor(facts, []),
    };
  },
});

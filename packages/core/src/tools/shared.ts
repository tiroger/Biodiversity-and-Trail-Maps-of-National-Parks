import type { DatabaseSync, SQLInputValue } from "node:sqlite";
import type { z } from "zod";

import type { FamilyRecord } from "../family/records.ts";
import { ofType } from "../family/records.ts";

export type ToolContext = {
  facts: DatabaseSync;
  family: FamilyRecord[];
  model: string;
  now: Date;
  newId: () => string;
  saveDraft: (draft: Extract<FamilyRecord, { type: "ai_draft" }>) => Promise<void>;
};

export type Source = { source_id: string; name: string; fetched_on: string };
export type ToolResult = Record<string, unknown> & { sources: Source[]; notes: string[] };

export type Tool<Schema extends z.ZodType = z.ZodType> = {
  name: string;
  description: string;
  input: Schema;
  run: (input: z.infer<Schema>, context: ToolContext) => ToolResult | Promise<ToolResult>;
};

/** A mistake in the request that Claude can read and correct. */
export class ToolInputError extends Error {}

export function defineTool<Schema extends z.ZodType>(tool: Tool<Schema>): Tool<Schema> {
  return tool;
}

export function all<T>(db: DatabaseSync, sql: string, ...params: SQLInputValue[]): T[] {
  return db.prepare(sql).all(...params) as T[];
}

export function sourcesFor(db: DatabaseSync, ids: Iterable<string>): Source[] {
  const wanted = JSON.stringify([...new Set(ids)]);
  return all<Source>(db, "SELECT source_id, name, fetched_on FROM source WHERE source_id IN (SELECT value FROM json_each(?)) ORDER BY source_id", wanted);
}

/** Accepts a park ID, or a name that matches exactly one park. */
export function resolvePark(db: DatabaseSync, reference: string): { park_id: string; name: string } {
  const text = reference.trim().toLowerCase();
  const parks = all<{ park_id: string; name: string }>(db, "SELECT park_id, name FROM park ORDER BY name");
  const plain = (value: string) => value.normalize("NFKD").replace(/[^\p{L}\p{N} ]/gu, "").toLowerCase();
  const short = (name: string) => plain(name).replace(/ national park( and preserve)?$|^national park of /g, "");
  const exact = parks.find((park) => park.park_id === text || plain(park.name) === plain(text) || short(park.name) === plain(text));
  if (exact) return exact;
  const matches = parks.filter((park) => plain(park.name).includes(plain(text)));
  if (matches.length === 1) return matches[0]!;
  if (!matches.length) throw new ToolInputError(`No national park matches "${reference}".`);
  throw new ToolInputError(`"${reference}" matches ${matches.length} parks: ${matches.slice(0, 5).map((park) => park.name).join(", ")}. Use one name.`);
}

export function resolveMember(family: FamilyRecord[], reference: string) {
  const members = ofType(family, "member");
  const found = members.find((member) => member.id === reference || member.nickname.toLowerCase() === reference.trim().toLowerCase());
  if (!found) throw new ToolInputError(`No family member "${reference}". Members: ${members.map((member) => member.nickname).join(", ")}.`);
  return found;
}

export function milesBetween(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }): number {
  const rad = Math.PI / 180;
  const h = Math.sin(((b.latitude - a.latitude) * rad) / 2) ** 2
    + Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) * Math.sin(((b.longitude - a.longitude) * rad) / 2) ** 2;
  return 3958.8 * 2 * Math.asin(Math.sqrt(h));
}

export const visitedParkIds = (family: FamilyRecord[], memberId?: string): Set<string> =>
  new Set(ofType(family, "visit").filter((visit) => !memberId || visit.member_ids.includes(memberId)).map((visit) => visit.park_id));

import { z } from "zod";

import { familyHistory } from "./family-history.ts";
import { findCampsites } from "./find-campsites.ts";
import { findParks } from "./find-parks.ts";
import { findThingsToDo } from "./find-things-to-do.ts";
import { parkDetails } from "./park-details.ts";
import { proposeTrip } from "./propose-trip.ts";
import { searchSpecies } from "./search-species.ts";
import type { Tool, ToolContext, ToolResult } from "./shared.ts";
import { ToolInputError } from "./shared.ts";

export type { ToolContext, ToolResult } from "./shared.ts";

const TOOLS: Tool<any>[] = [findParks, parkDetails, findCampsites, findThingsToDo, searchSpecies, familyHistory, proposeTrip];

/** Tool definitions in the shape the Claude Messages API takes. */
export const toolDefinitions = TOOLS.map((tool) => {
  const { $schema: _, ...input_schema } = z.toJSONSchema(tool.input, { io: "input" });
  return { name: tool.name, description: tool.description, input_schema };
});

/** Validates and runs one tool call. Input mistakes come back as text Claude can act on. */
export async function runTool(name: string, input: unknown, context: ToolContext): Promise<{ ok: true; result: ToolResult } | { ok: false; error: string }> {
  const tool = TOOLS.find((candidate) => candidate.name === name);
  if (!tool) return { ok: false, error: `Unknown tool "${name}".` };
  const parsed = tool.input.safeParse(input);
  if (!parsed.success) return { ok: false, error: z.prettifyError(parsed.error) };
  try {
    return { ok: true, result: await tool.run(parsed.data, context) };
  } catch (error) {
    if (error instanceof ToolInputError) return { ok: false, error: error.message };
    throw error;
  }
}

import { runTool } from "@parks/core/tools";
import { openFacts } from "@parks/core/open";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import buildSmallFacts from "../../../packages/core/test/build-facts";
import type { Question } from "@/lib/helper-answer";
import { askParkHelper, type HelperUse, onlyKnown, onlySafe } from "@/lib/server/park-helper";

let path = "";
const remove = buildSmallFacts({ provide: (_, value) => { path = value; } });
const facts = openFacts(path);
afterAll(() => { facts.close(); remove(); });

const ask: Question = { question: "A site for our tent in Sequoia in July", park: null, month: null, before: [] };
type Ground = { campground_id: string; sites: { site_id: string; name: string; loop: string; nights_open: number; nights_taken: number; usually_booked_days_ahead: number | null; nights_opened_up_again: number }[] };
const found = (await runTool("find_campsites", { park: "Sequoia", month: 7 }, { facts, family: [] } as never)) as unknown as { result: { campgrounds: Ground[] } };
const ground = found.result.campgrounds[0]!;
const [first, second] = ground.sites as [Ground["sites"][0], Ground["sites"][0]];

const usage = { input_tokens: 100, output_tokens: 10, cache_read_input_tokens: 50, cache_creation_input_tokens: 5 };
const search = (input: object = { park: "Sequoia", month: 7 }, name = "find_campsites") => ({ stop_reason: "tool_use", usage, content: [{ type: "thinking", thinking: "", signature: "s" }, { type: "tool_use", id: "t1", name, input }] });
const says = (reply: object, stop_reason = "end_turn") => ({ stop_reason, usage, content: [{ type: "text", text: JSON.stringify({ say: "These are good for tents.", month: 7, needs: ["tent"], picks: [], species: [], parks: [], things: [], ...reply }) }] });

/** A Claude that says what it is told to, and keeps what it was sent. */
function claude(...turns: object[]) {
  const sent: { messages: { role: string; content: Record<string, unknown>[] }[]; tools: { name: string }[]; tool_choice?: { type: string }; output_config: { format: object } }[] = [];
  const create = vi.fn(async (body: object) => { sent.push(structuredClone(JSON.parse(JSON.stringify(body)))); return turns[Math.min(sent.length, turns.length) - 1]; });
  return { client: { messages: { create } } as never, sent };
}
const camp = { camp: ground.campground_id, name: "Lodgepole Campground", park: "sequ" };
const uses: HelperUse[] = [];
const helper = (client: never, question = ask) => askParkHelper(question, { client, model: "test", facts, now: new Date("2027-01-01T12:00:00Z"), onUse: (use) => uses.push(use) });
beforeEach(() => { uses.length = 0; });

describe("the helper", () => {
  it("searches, and fills in the picks from the facts", async () => {
    const { client, sent } = claude(search(), says({ picks: [{ campground_id: ground.campground_id, site_id: first.site_id }, { campground_id: ground.campground_id, site_id: null }] }));
    const answer = await helper(client);
    expect(answer).toMatchObject({ say: "These are good for tents.", month: 7, needs: ["tent"] });
    expect(answer!.picks).toEqual([
      { ...camp, site: { id: first.site_id, name: first.name, loop: first.loop, months: { 7: [first.nights_open, first.nights_taken, first.usually_booked_days_ahead, first.nights_opened_up_again] } } },
      { ...camp, site: null },
    ]);
    expect(uses).toEqual([{ calls: 2, tools: ["find_campsites"], input: 200, cached: 100, written: 10, output: 20, ms: expect.any(Number), stop: "end_turn" }]);
    // What Claude said comes back to it unchanged, its thinking too, and the results follow in one message.
    expect(sent[1]!.messages[1]).toEqual({ role: "assistant", content: search().content });
    expect(sent[1]!.messages[2]!.content).toEqual([{ type: "tool_result", tool_use_id: "t1", content: expect.stringContaining(first.site_id), cache_control: { type: "ephemeral" } }]);
    expect(sent[1]!.messages[2]!.content[0]!.content).not.toMatch(/https?:|nights_|usually_booked/);
  });
  it("sends the question, the date and public facts, and nothing else", async () => {
    const { client, sent } = claude(says({}));
    await helper(client, { question: "Where?", park: "sequ", month: 7, before: [] });
    expect(sent[0]!.messages).toEqual([{ role: "user", content: [{ type: "text", text: "Today is 2027-01-01. The page shows Sequoia National Park. The page shows July. If the question says something else, go by the question." }, { type: "text", text: "Where?" }] }]);
    expect(sent[0]!.tools.map(({ name }: { name: string }) => name).sort()).toEqual(["find_campgrounds", "find_campsites", "find_parks", "find_things_to_do", "park_details", "search_species"]);
    expect(JSON.stringify(sent[0])).not.toMatch(/temperature|top_p|budget_tokens|fallbacks/);
    expect(sent[0]!.output_config.format).toMatchObject({ type: "json_schema", schema: { additionalProperties: false, required: ["say", "month", "needs", "picks", "species", "parks", "things"] } });
  });
  it("shows only places that the search found", async () => {
    const reply = { month: 13, picks: [{ campground_id: "made-up", site_id: null }, { campground_id: ground.campground_id, site_id: "999" }, { campground_id: "wrong", site_id: second.site_id }, { campground_id: "x", site_id: second.site_id }] };
    expect(await helper(claude(search(), says(reply)).client)).toMatchObject({ month: null, picks: [{ camp: ground.campground_id, site: null }, { camp: ground.campground_id, site: { id: second.site_id, months: {} } }] });
    // Real, but never looked up.
    expect((await helper(claude(says({ picks: [{ campground_id: ground.campground_id, site_id: first.site_id }] })).client))!.picks).toEqual([]);
  });
  it("lets Claude mend a wrong search, and runs no tool of another kind", async () => {
    const { client, sent } = claude(search({ park: "Nowhere", month: 7 }), search({ kind: "visit" }, "family_history"), says({}));
    await helper(client);
    expect(sent[1]!.messages[2]!.content[0]!).toMatchObject({ is_error: true, content: expect.stringContaining("No national park matches") });
    expect(sent[2]!.messages[4]!.content[0]!).toMatchObject({ is_error: true, content: 'There is no tool "family_history".' });
  });
  it("stops after six calls, and asks for an answer in the last", async () => {
    const { client, sent } = claude(search());
    expect(await helper(client)).toBeNull();
    expect(sent).toHaveLength(6);
    expect(JSON.stringify(sent[5]).match(/"cache_control"/g)).toHaveLength(4); // Bedrock refuses a fifth.
    expect(sent.map(({ tool_choice }) => tool_choice?.type)).toEqual([undefined, undefined, undefined, undefined, undefined, "none"]);
  });
  it("shows nothing when Claude declines or is cut off, and runs no half-written search", async () => {
    for (const stop_reason of ["refusal", "max_tokens", "schema_enforcement_failed"]) {
      const { client, sent } = claude({ ...search(), stop_reason });
      expect(await helper(client)).toBeNull();
      expect(sent).toHaveLength(1);
    }
    expect(await helper(claude({ stop_reason: "end_turn", usage, content: [{ type: "text", text: "Hello!" }] }).client)).toBeNull();
    expect(await helper(claude({ stop_reason: "end_turn", usage, content: [] }).client)).toBeNull();
  });
  it("offers no campground that is closed that month", async () => {
    const pines = { campground_id: "romo-pines", site_id: null };
    for (const [month, picks] of [[1, 0], [7, 1]] as const) expect((await helper(claude(search({ month: 7 }, "find_campgrounds"), says({ month, picks: [pines] })).client))!.picks).toHaveLength(picks);
  });
  it("shows living things, parks and things to do that the search found, with their facts", async () => {
    const bear = (await runTool("search_species", { name: "bear" }, { facts, family: [] } as never)) as unknown as { result: { species: { species_ids: string[]; common_name: string; parks: { park_id: string }[] }[] } };
    const { species_ids: [id], common_name, parks } = bear.result.species[0]!;
    const { client } = claude(search({ name: "bear" }, "search_species"), says({ say: "Bears live here.", month: null, needs: [], species: [id, id, "unicornus-rex"], parks: [parks[0]!.park_id, "nope"] }));
    const answer = (await helper(client))!;
    expect(answer.species).toMatchObject([{ id, common: common_name, parks: expect.arrayContaining([parks[0]!.park_id]) }]);
    expect(answer.parks).toMatchObject([{ id: parks[0]!.park_id, name: expect.stringContaining("National Park") }]);
    // Real, but never looked up.
    expect((await helper(claude(says({ species: [id], parks: ["sequ"] })).client))!).toMatchObject({ species: [], parks: [] });
  });
  it("tells Claude what was asked before, apart from the new question", async () => {
    const { client, sent } = claude(says({}));
    await helper(client, { ...ask, question: "And in winter?", before: [{ question: "Where do bears live?", say: "In many parks." }] });
    expect(sent[0]!.messages[0]!.content.map(({ text }) => text)).toEqual([expect.any(String), expect.stringContaining("Question: Where do bears live?\nAnswer: In many parks."), "And in winter?"]);
  });
  it("lets Claude say how fast an animal runs, but not make up a price, an hour or a count", () => {
    const known = new Set(["35", "12"]);
    for (const fine of ["A bison can run 35 miles an hour.", "Pronghorns can run about 55 miles an hour.", "It costs $35 for a car.", "Grizzlies are on the list of 12 national parks.", "Call 911 first.", "Geysers erupt when water boils far below."]) expect(onlyKnown(fine, known)).toBe(fine);
    for (const wrong of ["It costs $80 for a car.", "The gate opens at 7.", "There are 14 kinds of owls.", "See www.example.com."]) expect(onlyKnown(wrong, known)).toBe("");
  });
  it("drops numbers and promises it cannot know", () => {
    expect(onlySafe("St. Mary has shade by the lake. It was 97 percent full.", "")).toBe("St. Mary has shade by the lake.");
    expect(onlySafe("Site 12 is available. It is quiet.", "")).toBe("It is quiet.");
    expect(onlySafe("These sites are free right now.", "")).toBe("");
    for (const claim of ["Look Rock has room.", "There is still some space.", "Lots of campgrounds still have room next weekend.", "Glacier has spots that families can still get.", "Last year these often had room.", "Sites there were usually booked only a day or two ahead.", "Some opened up again after cancellations.", "Upper Pines is open in August, so it is a good choice for that month.", "These sites are the best bets for October.", "Slough Creek y Tower Fall se llenaron casi siempre."]) expect(onlySafe(claim, "")).toBe("");
    for (const fine of ["Zion has sites with full hookups.", "We cannot see where your family camped last year.", "Many Glacier is closed in January.", "You may need to fill water at a tank.", "Is open from May, and has shady sites.", "Estas parcelas tienen sombra."]) expect(onlySafe(fine, "")).toBe(fine);
    expect(onlySafe("B010 is in the shade.", "Which one? B010")).toBe("B010 is in the shade.");
    expect(onlySafe("They fit your 24 foot trailer.", "We have a 24 ft trailer")).toBe("They fit your 24 foot trailer.");
    const long = "These sites lie under tall trees and close to the lake. ";
    expect(onlySafe(long.repeat(9), "")).toBe(long.repeat(5).trim());
    expect(onlySafe("Look at https://example.com for more. Bring a <b>tent</b>.", "")).toBe("");
  });
});

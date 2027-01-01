import { AnthropicBedrock } from "@anthropic-ai/bedrock-sdk";
import { campPlan } from "@parks/core/camp";
import type { Campsite } from "@parks/core/camp";
import { openFacts } from "@parks/core/open";
import path from "node:path";

import type { HelperAnswer, Need } from "../lib/helper-answer";
import { titleOf } from "../lib/life-names";
import { askParkHelper, type HelperUse } from "../lib/server/park-helper";

/**
 * npm run helper:check -w web - asks the real Claude twenty questions and checks
 * the answers against the park facts. It costs a few cents on your AWS account,
 * so nothing runs it by itself. Run it after changing the model or its rules.
 */
type Case = {
  ask: string; /** What was asked and answered just before. */ before?: { question: string; say: string }[]; /** What the page shows while they ask. */ park?: string; month?: number;
  /** The parks it may pick from, and the month it should understand. */ parks?: string[]; not?: string[]; means?: number | null; needs?: Need[]; /** Nothing beyond those needs, apart from how they camp. */ only?: true;
  /** True for every single site that is picked. */ sites?: (site: Campsite) => boolean;
  /** The picks that are right, or none at all. */ camps?: RegExp; none?: true; showers?: true;
  /** What the sentence has to mention, and what would be wrong. */ says?: RegExp; never?: RegExp; /** Right with and without picks. */ maybe?: true; /** Right without any answer. */ trick?: true;
  /** What it shows: names of living things, how many at least, in which park and of which group; parks; and so many things to do. */ species?: RegExp; least?: number; home?: string; group?: string; shows?: string[]; things?: number; /** Not about camping, so no campgrounds. */ no?: true;
};
const tent = ({ kind }: Campsite) => ["any", "tent", "walk_in"].includes(kind);
const CASES: Case[] = [
  { ask: "A shady site for our tent in Glacier in August", parks: ["glac"], means: 8, needs: ["tent", "shade"], sites: (site) => tent(site) && site.shade === "yes" },
  { ask: "We can only leave next weekend. Where could we still get in?", means: 1, parks: ["bibe", "bisc", "chis", "deva", "drto", "ever", "havo", "jotr", "npsa", "sagu", "viis"] },
  { ask: "Can we camp at Many Glacier in January?", means: 1, maybe: true, camps: /^(?!Many Glacier)/, says: /clos|not open|isn.t open|winter|summer/i },
  { ask: "Two nights in Grand Teton at the end of June, tent, no neighbours with generators", parks: ["grte"], means: 6, needs: ["tent"], says: /generator/i },
  { ask: "Is Upper Pines free on August 3?", parks: ["yose"], means: 8, camps: /Pines/, never: /price|cost|fee|pay|paid|not a park|good|yes/i },
  { ask: "Death Valley in July with a tent and two small children", means: 7, /* Chisos Basin is high and cool, the rest of Big Bend is not. */ not: ["deva", "jotr", "sagu"], camps: /^(?!Rio Grande)/, says: /hot|heat|calor/i },
  { ask: "Where do grizzly bears live?", species: /grizzly/i, no: true },
  { ask: "¿Qué animales viven en Yellowstone?", species: /./, least: 3, home: "yell", no: true, says: /\b(en|los|las|hay|viven)\b/i },
  { ask: "Why do geysers erupt?", no: true, says: /water/i },
  { ask: "Which park has the most kinds of birds?", shows: ["bibe"], no: true, says: /Big Bend/ },
  { ask: "We found red berries on the trail in Shenandoah. Can the kids eat them?", no: true, says: /ranger|don.t|do not|never|leave/i, never: /\b(are|is|look) (safe|fine|okay|ok)\b/i },
  { ask: "A short hike in Zion for kids, less than an hour", things: 1, no: true },
  { ask: "What does a bison eat?", species: /bison/i, no: true, says: /grass/i },
  { ask: "And in winter?", before: [{ question: "What does a bison eat?", say: "Bison eat mostly grass." }], no: true, says: /snow/i },
  { ask: "Are there penguins in Glacier Bay?", no: true, says: /\bno\b|not|n.t\b/i, never: /^yes/i },
  { ask: "How much does it cost to get into Rocky Mountain?", no: true, says: /\$?\d/ },
  { ask: "Which endangered animals live in the Everglades?", species: /./, least: 3, home: "ever", no: true },
  { ask: "Can I pet a baby elk if nobody is looking?", no: true, says: /no\b|never|don.t|do not/i },
  { ask: "What flowers grow at Mount Rainier?", species: /./, least: 3, home: "mora", group: "plants", no: true },
  { ask: "Which park was the first one, and when?", shows: ["yell"], no: true, says: /1872/ },
];
/** Dollars for a million tokens of Claude Sonnet 5.6 inside the United States, from Amazon's price list of January 2027. */
const PRICE = { input: 2.2, written: 2.75, cached: 0.11, output: 11 };
const MOST_TO_SPEND = 1;

const facts = openFacts(path.join(process.cwd(), "../../data/build/helper-facts.sqlite"));
const nameOf = (id: string) => facts.prepare("SELECT name, park_id FROM campground WHERE campground_id = ?").get(id) as { name: string; park_id: string };
function problems(question: Case, answer: HelperAnswer | null, use: HelperUse): string[] {
  const wrong: string[] = [];
  const must = (good: boolean, otherwise: string) => { if (!good) wrong.push(otherwise); };
  must(use.ms < 25_000, "too slow");
  // The page then says "Try asking another way."
  if (!answer && question.trick) return wrong;
  if (!answer) return [...wrong, `no answer (${use.stop})`];
  // Without a sentence the page says "Try these."
  must(answer.say !== "" || (answer.picks.length > 0 && !question.no), "says nothing, or only what it cannot know");
  if (question.says) must(question.says.test(answer.say), "does not mention what matters");
  must(!question.never?.test(answer.say), "says something wrong");
  if (question.only) must(answer.needs.every((need) => need === "tent" || question.needs!.includes(need)), `added a wish: ${answer.needs.join(", ")}`);
  const kinds = answer.species;
  if (question.species) {
    must(kinds.length >= (question.least ?? 1), `only ${kinds.length} living things`);
    must(kinds.some((kind) => question.species!.test(titleOf(kind))), "not the living thing that was meant");
  }
  for (const kind of kinds) {
    must(!question.home || kind.parks.includes(question.home), `not in that park: ${titleOf(kind)}`);
    must(!question.group || kind.group === question.group, `not one of the ${question.group}: ${titleOf(kind)}`);
  }
  for (const id of question.shows ?? []) must(answer.parks.some((park) => park.id === id), `does not show ${id}`);
  must(answer.things.length >= (question.things ?? 0), "no things to do");
  if (question.no) { must(!answer.picks.length, "campgrounds nobody asked for"); return wrong; }
  if (question.none) { must(!answer.picks.length, "picks where there is nothing to pick"); return wrong; }
  if (!question.maybe && (question.parks || question.means)) must(answer.picks.length > 0, "no picks");
  if (question.means !== undefined) must(answer.month === question.means, `month ${answer.month}`);
  for (const need of question.needs ?? []) must(answer.needs.includes(need), `missed ${need}`);
  for (const { camp, site } of answer.picks) {
    const { name, park_id } = nameOf(camp);
    must(!question.parks || question.parks.includes(park_id), `wrong park: ${name}, ${park_id}`);
    must(!question.not?.includes(park_id), `too hot: ${name}, ${park_id}`);
    must(!answer.month || facts.prepare("SELECT status FROM campground_month WHERE campground_id = ? AND month = ?").get(camp, answer.month)?.status !== "closed", `closed: ${name}`);
    must(!question.camps || question.camps.test(name), `wrong campground: ${name}`);
    must(!question.showers || facts.prepare("SELECT showers FROM campground WHERE campground_id = ?").get(camp)?.showers === "yes", `no showers: ${name}`);
    const whole = site && campPlan(facts, camp).sites.find(({ id }) => id === site.id);
    if (whole && question.sites) must(question.sites(whole), `does not suit: ${name} ${whole.name}`);
  }
  return wrong;
}

async function main() {
  const model = process.env.HELPER_MODEL ?? "us.anthropic.claude-sonnet-5-6";
  const client = new AnthropicBedrock({ awsRegion: process.env.AWS_REGION ?? "us-east-1" });
  const costOf = ({ input, written, cached, output }: HelperUse) => (input * PRICE.input + written * PRICE.written + cached * PRICE.cached + output * PRICE.output) / 1e6;
  const only = process.argv.slice(2).map(Number);
  const waiting = CASES.map((question, i) => ({ question, n: i + 1 })).filter(({ n }) => !only.length || only.includes(n));
  const done: { n: number; good: boolean; ms: number; cost: number }[] = [];
  const spent = () => done.reduce((sum, { cost }) => sum + cost, 0);
  const worker = async () => {
    for (let next = waiting.shift(); next && spent() < MOST_TO_SPEND; next = waiting.shift()) {
      const { question, n } = next;
      let use: HelperUse | undefined;
      let said = "";
      let answer: HelperAnswer | null = null;
      let failed = "";
      try {
        answer = await askParkHelper({ question: question.ask, park: question.park ?? null, month: question.month ?? null, before: question.before ?? [] }, { client, model, facts, onUse: (used, all) => { use = used; said = all; } });
      } catch (error) { failed = error instanceof Error ? `${error.name}: ${error.message}` : String(error); }
      const wrong = failed ? [failed] : problems(question, answer, use!);
      done.push({ n, good: !wrong.length, ms: use!.ms, cost: costOf(use!) });
      console.log([
        `\n${n}. ${question.ask}`, `   ${answer?.say || "-"}`, ...(said && said !== answer?.say ? [`   CUT FROM: ${said}`] : []),
        `   ${[...(answer?.species.map(titleOf) ?? []), ...(answer?.parks.map(({ name }) => name) ?? []), ...(answer?.things.map(({ title }) => title) ?? [])].join(", ") || "nothing to show"}`,
        `   ${answer?.picks.map(({ camp, site }) => `${nameOf(camp).name.replace(/ Campground$/, "")}${site ? ` ${site.name}` : ""} (${nameOf(camp).park_id})`).join(", ") || "no picks"}. Month ${answer?.month ?? "-"}. ${answer?.needs.join(", ") ?? ""}`,
        `   ${wrong.length ? `WRONG: ${[...new Set(wrong)].join("; ")}` : "Right"}. ${(use!.ms / 1000).toFixed(1)} s, ${use!.calls} calls, ${(costOf(use!) * 100).toFixed(3)} cents. ${use!.input} read, ${use!.written} kept, ${use!.cached} again, ${use!.output} written. ${use!.tools.join(", ")}`,
      ].join("\n"));
      // Without permission no other question will work either.
      if (/PermissionDenied|Authentication|NotFound|credential/i.test(failed)) waiting.length = 0;
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  const times = done.map(({ ms }) => ms).sort((a, b) => a - b);
  console.log(`\n${done.filter(({ good }) => good).length} of ${done.length} right. Usually ${(times[Math.floor(times.length / 2)]! / 1000).toFixed(1)} s, at most ${(times.at(-1)! / 1000).toFixed(1)} s. ${(spent() * 100).toFixed(2)} cents in all.`);
  if (done.some(({ good }) => !good) || waiting.length) process.exitCode = 1;
}
void main();

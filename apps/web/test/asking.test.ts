import { describe, expect, it } from "vitest";

import { parksIn } from "@/lib/asking";
import type { HelperAnswer } from "@/lib/helper-answer";

const none: HelperAnswer = { say: "", month: null, needs: [], picks: [], species: [], parks: [], things: [] };
const kind = (id: string, parks: string[], picture: object | null = {}) => ({ id, parks, picture }) as HelperAnswer["species"][number];
const park = (id: string) => ({ id }) as HelperAnswer["parks"][number];

describe("the parks an answer lights up", () => {
  it("are those of the animal in the photo, until another is pointed at", () => {
    const answer = { ...none, species: [kind("unseen", ["dena"], null), kind("wolf", ["yell", "isro"]), kind("robin", ["acad"])], parks: [park("glac")] };
    expect(parksIn(answer, null)).toEqual(["yell", "isro"]);
    expect(parksIn(answer, "robin")).toEqual(["acad"]);
    expect(parksIn(answer, "glac")).toEqual(["glac"]);
    expect(parksIn(answer, "gone")).toEqual(["yell", "isro"]);
  });
  it("are the parks themselves, or where there is something to do", () => {
    expect(parksIn({ ...none, parks: [park("bibe"), park("deva")] }, null)).toEqual(["bibe", "deva"]);
    expect(parksIn({ ...none, things: [{ id: "walk", park: "zion" }] as HelperAnswer["things"] }, null)).toEqual(["zion"]);
    expect(parksIn(none, null)).toEqual([]);
  });
});

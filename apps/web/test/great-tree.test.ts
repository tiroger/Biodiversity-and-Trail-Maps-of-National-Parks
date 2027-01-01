import type { AllLife, LifeSpecies } from "@parks/core/life";
import { expect, it } from "vitest";

import { growGreat, placesIn } from "@/lib/great-tree";
import { arrange, growTree } from "@/lib/tree-layout";

// Park 0 has the bear, the wolf and the trout. Park 1 has the wolf and both trees.
const code = (...parks: number[]) => parks.map((park, i) => String.fromCharCode(48 + park + (i === parks.length - 1 ? 144 : 0))).join("");
const all: AllLife = {
  groups: [["fish", [["Salmoniformes", [["Salmonidae", 1]]]]], ["mammals", [["Carnivora", [["Canidae", 1], ["Ursidae", 1]]]]], ["plants", [["Pinales", [["Pinaceae", 2]]]]]],
  parks: code(0) + code(0, 1) + code(0) + code(1) + code(1),
};
const species = (id: string, group: string, order: string, family: string) => ({ id, group, order, family, common: id, scientific: id, parks: [] }) as unknown as LifeSpecies;

it("gives every park its own leaves", () => {
  const great = growGreat(all);
  expect(great.leaves).toHaveLength(5);
  expect(great.ofPark[0]!.map((leaf) => leaf.parent!.family).sort()).toEqual(["Canidae", "Salmonidae", "Ursidae"]);
  expect(great.ofPark[1]!.map((leaf) => leaf.parent!.family).sort()).toEqual(["Canidae", "Pinaceae", "Pinaceae"]);
});

it("starts each leaf of a park's tree from the same family in the great tree", () => {
  const great = growGreat(all);
  arrange(great, null, 300);
  const tree = growTree([species("bear", "mammals", "Carnivora", "Ursidae"), species("wolf", "mammals", "Carnivora", "Canidae"), species("trout", "fish", "Salmoniformes", "Salmonidae")]);
  arrange(tree, null, 300);
  const places = placesIn(great, 0, tree);
  for (const leaf of tree.leaves) expect(great.ofPark[0]!.find((like) => like.target === places.get(leaf))!.parent!.family).toBe(leaf.parent.family);
  expect(places.size).toBe(tree.nodes.length);
});

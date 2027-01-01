import type { LifeSpecies } from "@parks/core/life";
import * as d3 from "d3";

import { GROUPS } from "./life-names";

const TAU = 2 * Math.PI;
const GAP = 0.035;
export const DEPTH_RADIUS = [0, 0.16, 0.42, 0.66, 1];

type Polar = { a: number; r: number };
export type TreeNode = {
  key: string;
  depth: number;
  parent: TreeNode | null;
  children: TreeNode[];
  leaves: number;
  group: (typeof GROUPS)[number];
  order: string | null;
  family: string | null;
  species: LifeSpecies | null;
  target: Polar;
  now: Polar | null;
  at: Polar;
  span: [number, number];
  leafRoom: number;
  /** The smallest a leaf is drawn: less in a very crowded branch, so that it does not become one solid block. */
  leafSize: number;
};
export type Leaf = TreeNode & { species: LifeSpecies; parent: TreeNode };
export type Tree = { root: TreeNode; nodes: TreeNode[]; leaves: Leaf[] };

export function node(key: string, parent: TreeNode | null, extra: Partial<TreeNode>): TreeNode {
  const made: TreeNode = {
    key, depth: parent ? parent.depth + 1 : 0, parent, children: [], leaves: 0, group: parent?.group ?? GROUPS[0]!, order: null, family: null, species: null,
    target: { a: 0, r: 0 }, now: null, at: { a: 0, r: 0 }, span: [0, 0], leafRoom: 0, leafSize: 1.5, ...extra,
  };
  parent?.children.push(made);
  return made;
}

/** Counts the leaves of every branch, and lists its nodes from the root outwards. */
export function finish(root: TreeNode): TreeNode[] {
  const nodes: TreeNode[] = [];
  (function walk(n: TreeNode) {
    nodes.push(n);
    n.children.forEach(walk);
    if (n.children.length) n.leaves = d3.sum(n.children, (c) => c.leaves);
  })(root);
  return nodes;
}

/** Builds the tree once per park: root, group, order, family, species. */
export function growTree(species: LifeSpecies[]): Tree {
  const byName = <T>(entries: Iterable<[string, T]>) => d3.sort(entries, (a, b) => d3.ascending(a[0], b[0]));
  const root = node("root", null, {});
  const grouped = d3.group(species, (s) => s.group, (s) => s.order ?? "", (s) => s.family ?? "");
  for (const group of GROUPS) {
    const orders = grouped.get(group.id);
    if (!orders) continue;
    const g = node(group.id, root, { group });
    for (const [order, families] of byName(orders)) {
      const o = node(`${group.id}/${order}`, g, { order: order || null });
      for (const [family, list] of byName(families)) {
        const f = node(`${group.id}/${order}/${family}`, o, { family: family || null });
        for (const s of d3.sort(list, (x) => x.common ?? x.scientific)) node(s.id, f, { species: s, leaves: 1 });
      }
    }
  }
  const nodes = finish(root);
  return { root, nodes, leaves: nodes.filter((n): n is Leaf => n.depth === 4) };
}

/**
 * Gives every node a target angle and radius. Branches share the circle by the
 * square root of their size, so 60 mammals stay visible beside 1,700 plants.
 * An opened branch takes most of the circle.
 */
export function arrange(tree: { root: TreeNode }, focus: string | null, radius: number) {
  const groups = tree.root.children;
  const weight = (g: TreeNode) => Math.sqrt(g.leaves) + 3;
  const free = TAU - GAP * groups.length;
  const others = d3.sum(groups, (g) => (g.key === focus ? 0 : weight(g)));
  const share = (g: TreeNode) => (focus ? (g.key === focus ? (others ? 0.86 : 1) : (0.14 * weight(g)) / others) : weight(g) / others) * free;

  const focused = groups.find((g) => g.key === focus);
  let angle = -Math.PI / 2;
  if (focused) {
    for (const g of groups) { if (g === focused) break; angle -= share(g) + GAP; }
    angle -= share(focused) / 2;
  }
  tree.root.target = { a: 0, r: 0 };
  for (const g of groups) {
    const span = share(g);
    g.span = [angle, angle + span];
    const leaves: TreeNode[] = [];
    (function collect(n: TreeNode) { if (n.depth === 4) leaves.push(n); else n.children.forEach(collect); })(g);
    // Crowded leaves spread inward in a fixed, uneven pattern, like foliage.
    const room = (span * radius) / leaves.length;
    const depth = Math.min(0.24, Math.max(0, 7 / room - 1) * 0.028);
    leaves.forEach((leaf, i) => { leaf.target = { a: angle + (span * (i + 0.5)) / leaves.length, r: 1 - depth * ((i * 0.618034) % 1) }; });
    g.leafRoom = room;
    g.leafSize = depth ? Math.max(0.6, Math.min(1.5, Math.sqrt(room * depth * radius) * 0.36)) : 1.5;
    (function centre(n: TreeNode): number {
      if (n.depth === 4) return n.target.a;
      const angles = n.children.map(centre);
      n.target = { a: (angles[0]! + angles.at(-1)!) / 2, r: DEPTH_RADIUS[n.depth]! };
      return n.target.a;
    })(g);
    angle += span + GAP;
  }
}

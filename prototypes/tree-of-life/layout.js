import { GROUPS } from "./names.js";

const TAU = 2 * Math.PI;
const GAP = 0.035;
export const DEPTH_RADIUS = [0, 0.16, 0.42, 0.66, 1];

/** Builds the tree once per park: root, group, order, family, species. */
export function growTree(species) {
  const node = (key, depth, parent, extra) => ({ key, depth, parent, children: [], leaves: 0, ...extra });
  const root = node("root", 0, null, {});
  const compare = d3.ascending;
  const grouped = d3.group(species, (s) => s.group, (s) => s.order ?? "", (s) => s.family ?? "");
  for (const group of GROUPS) {
    const orders = grouped.get(group.id);
    if (!orders) continue;
    const g = node(group.id, 1, root, { group });
    root.children.push(g);
    for (const [order, families] of d3.sort(orders, (a, b) => compare(a[0], b[0]))) {
      const o = node(`${group.id}/${order}`, 2, g, { group, order: order || null });
      g.children.push(o);
      for (const [family, list] of d3.sort(families, (a, b) => compare(a[0], b[0]))) {
        const f = node(`${group.id}/${order}/${family}`, 3, o, { group, family: family || null });
        o.children.push(f);
        for (const s of d3.sort(list, (x) => x.common ?? x.scientific)) f.children.push(node(s.id, 4, f, { group, species: s, leaves: 1 }));
      }
    }
  }
  const nodes = [];
  (function walk(n) {
    nodes.push(n);
    n.children.forEach(walk);
    if (n.children.length) n.leaves = d3.sum(n.children, (c) => c.leaves);
  })(root);
  return { root, nodes, leaves: nodes.filter((n) => n.depth === 4) };
}

/**
 * Gives every node a target angle and radius. Branches share the circle by the
 * square root of their size, so 60 mammals stay visible beside 1,700 plants.
 * An opened branch takes most of the circle.
 */
export function arrange(tree, focus, radius) {
  const groups = tree.root.children;
  const weight = (g) => Math.sqrt(g.leaves) + 3;
  const free = TAU - GAP * groups.length;
  const others = d3.sum(groups, (g) => (g.key === focus ? 0 : weight(g)));
  const share = (g) => (focus ? (g.key === focus ? (others ? 0.86 : 1) : (0.14 * weight(g)) / others) : weight(g) / others) * free;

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
    const leaves = [];
    (function collect(n) { n.depth === 4 ? leaves.push(n) : n.children.forEach(collect); })(g);
    // Crowded leaves spread inward in a fixed, uneven pattern, like foliage.
    const room = (span * radius) / leaves.length;
    const depth = Math.min(0.24, Math.max(0, 7 / room - 1) * 0.028);
    leaves.forEach((leaf, i) => {
      leaf.target = { a: angle + (span * (i + 0.5)) / leaves.length, r: 1 - depth * ((i * 0.618034) % 1) };
    });
    g.leafRoom = room;
    (function centre(n) {
      if (n.depth === 4) return n.target.a;
      const angles = n.children.map(centre);
      n.target = { a: (angles[0] + angles.at(-1)) / 2, r: DEPTH_RADIUS[n.depth] };
      return n.target.a;
    })(g);
    angle += span + GAP;
  }
}

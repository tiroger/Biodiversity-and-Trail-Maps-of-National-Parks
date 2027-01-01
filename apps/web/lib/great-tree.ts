import { type AllLife, readParks } from "@parks/core/life";
import * as d3 from "d3";

import { GROUPS } from "./life-names";
import { arrange, DEPTH_RADIUS, finish, node, type Tree, type TreeNode } from "./tree-layout";

type Polar = { a: number; r: number };
/** One tree with every living thing in all the parks. */
export type Great = { root: TreeNode; leaves: TreeNode[]; /** The leaves of each park, by its place in the list of parks. */ ofPark: TreeNode[][] };
const TAU = 2 * Math.PI;

let great: Promise<Great> | undefined;
let grown: Great | null = null;
/** The great tree, if it has been loaded before. */
export const grownTree = () => grown;
/** Downloaded once. */
export function greatTree(): Promise<Great> {
  if (!great) {
    great = fetch("/life/data/all").then(async (response) => {
      if (!response.ok) throw new Error("Could not load the great tree");
      return (grown = growGreat(await response.json() as AllLife));
    });
    great.catch(() => { great = undefined; });
  }
  return great;
}

export function growGreat({ groups, parks }: AllLife): Great {
  const root = node("root", null, {});
  const branches = new Map(groups);
  const ofPark: TreeNode[][] = [];
  // The lists follow the file, and the branches stand in the same order as in every park's own tree.
  const lists = readParks(parks);
  const starts = new Map<string, number>();
  let sum = 0;
  for (const [id, orders] of groups) { starts.set(id, sum); sum += d3.sum(orders, ([, families]) => d3.sum(families, ([, kinds]) => kinds)); }
  for (const group of GROUPS) {
    const orders = branches.get(group.id);
    if (!orders) continue;
    let at = starts.get(group.id)!;
    const g = node(group.id, root, { group });
    for (const [order, families] of orders) {
      const o = node(order, g, { order });
      for (const [family, kinds] of families) {
        const f = node(family, o, { family });
        for (let i = 0; i < kinds; i++) {
          const leaf = node("", f, { leaves: 1 });
          for (const park of lists[at++]!) (ofPark[park] ??= []).push(leaf);
        }
      }
    }
  }
  return { root, leaves: finish(root).filter((n) => n.depth === 4), ofPark };
}

/** Where every part of a park's tree is found in the great one. Both keep the same order, so each leaf has its like there. */
export function placesIn(great: Great, park: number, tree: Tree): Map<TreeNode, Polar> {
  const there = d3.group(great.ofPark[park] ?? [], (leaf) => leaf.group.id);
  const places = new Map<TreeNode, Polar>([[tree.root, { a: 0, r: 0 }]]);
  for (const g of tree.root.children) {
    const like = there.get(g.group.id) ?? [];
    let i = 0;
    (function place(n: TreeNode): number {
      if (n.depth === 4) {
        const at = like[Math.floor((i++ * like.length) / g.leaves)]?.target ?? n.target;
        places.set(n, at);
        return at.a;
      }
      const angles = n.children.map(place);
      const a = (angles[0]! + angles.at(-1)!) / 2;
      places.set(n, { a, r: DEPTH_RADIUS[n.depth]! });
      return a;
    })(g);
  }
  return places;
}

/** The great tree at one size. It is drawn once, and each park's share of it once more, because 46,000 leaves are too many to draw for every frame. */
export class GreatPicture {
  readonly whole: HTMLCanvasElement;
  private shares = new Map<number, HTMLCanvasElement>();

  constructor(private great: Great, readonly w: number, readonly h: number, readonly r: number, private ratio: number) {
    arrange(great, null, r);
    this.whole = this.paint(null);
  }

  share(park: number): HTMLCanvasElement {
    let share = this.shares.get(park);
    if (!share) this.shares.set(park, (share = this.paint(park)));
    return share;
  }
  /** A large screen's picture takes several megabytes, so only those in use are kept. */
  keep(parks: number[]) { for (const park of this.shares.keys()) if (!parks.includes(park)) this.shares.delete(park); }

  private point({ a, r }: Polar): [number, number] { return [this.w / 2 + Math.cos(a) * r * this.r, this.h / 2 + Math.sin(a) * r * this.r]; }

  private paint(park: number | null) {
    const canvas = document.createElement("canvas");
    canvas.width = this.w * this.ratio;
    canvas.height = this.h * this.ratio;
    const ctx = canvas.getContext("2d")!;
    ctx.scale(this.ratio, this.ratio);
    ctx.lineCap = "round";
    const own = park === null ? this.great.leaves : this.great.ofPark[park] ?? [];
    const branch = (n: TreeNode) => {
      const from = n.parent!.target;
      const mid = (from.r + n.target.r) / 2;
      ctx.moveTo(...this.point(from));
      ctx.bezierCurveTo(...this.point({ a: n.parent!.depth ? from.a : n.target.a, r: mid }), ...this.point({ a: n.target.a, r: mid }), ...this.point(n.target));
    };
    for (const [group, leaves] of d3.group(own, (leaf) => leaf.group)) {
      // How many of these leaves each branch carries.
      const load = new Map<TreeNode, number>();
      for (const leaf of leaves) for (let n = leaf.parent!; n.parent; n = n.parent) load.set(n, (load.get(n) ?? 0) + 1);
      ctx.strokeStyle = ctx.fillStyle = group.color;
      const every = Math.ceil(leaves.length / (TAU * this.r * 0.35));
      ctx.globalAlpha = park === null ? 0.16 : 0.34;
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      leaves.forEach((leaf, i) => { if (i % every === 0) branch(leaf); });
      ctx.stroke();
      // The great tree has 2,900 families side by side, so its finest branches are light. Otherwise they would be one solid ring.
      const width = (n: TreeNode) => {
        const full = Math.sqrt(load.get(n)!);
        return park !== null ? Math.max(0.6, Math.min(14, Math.round(full * 0.84) / 2)) : n.depth === 3 ? 0.5 : Math.max(0.5, Math.round(full * (n.depth === 2 ? 0.1 : 0.16) * (this.r / 260)) / 2 + 0.5);
      };
      for (const [fine, same] of d3.group(d3.sort(load.keys(), (n) => -n.depth), (n) => `${n.depth === 3 ? 1 : 0}/${width(n)}`)) {
        ctx.globalAlpha = park === null && fine.startsWith("1") ? 0.4 : 1;
        ctx.lineWidth = Number(fine.slice(2));
        ctx.beginPath();
        same.forEach(branch);
        ctx.stroke();
      }
      const size = park === null ? 1 : Math.max(1.3, Math.min(2.8, 90 / Math.sqrt(own.length)));
      if (park !== null) ctx.fillStyle = d3.interpolateRgb(group.color, "#fff")(0.35);
      ctx.globalAlpha = park === null ? 0.85 : 1;
      ctx.beginPath();
      for (const leaf of leaves) {
        const [x, y] = this.point(leaf.target);
        if (size < 1.6) ctx.rect(x - size / 2, y - size / 2, size, size);
        else { ctx.moveTo(x + size / 2, y); ctx.arc(x, y, size / 2, 0, 7); }
      }
      ctx.fill();
    }
    return canvas;
  }
}

/** The last one is kept, so that coming back to the tree costs nothing. */
let last: { key: string; great: Great; picture: GreatPicture } | null = null;
export function pictureOf(great: Great, w: number, h: number, r: number, ratio: number): GreatPicture {
  const key = [w, h, r, ratio].join();
  if (last?.key !== key || last.great !== great) last = { key, great, picture: new GreatPicture(great, w, h, r, ratio) };
  return last.picture;
}

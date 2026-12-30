import type { LifeSpecies } from "@parks/core/life";
import * as d3 from "d3";

import { orderName, titleOf } from "./life-names";
import type { Leaf, Tree, TreeNode } from "./tree-layout";
import { arrange } from "./tree-layout";

const INK = "#f2f6ea";
const GROUND = "#0f3536";
const SUN = "#ffd34e";
const POSTER = '"Londrina Solid", sans-serif';
const TEXT = '"Atkinson Hyperlegible", sans-serif';
const clip = (text: string, length: number) => (text.length > length ? `${text.slice(0, length - 1).trimEnd()}…` : text);

export type View = { focus: string | null; pinned: Leaf | null; lit: ((species: LifeSpecies) => boolean) | null; found: Set<string> };

/** Draws one tree on a canvas. React decides what is chosen; this decides how it looks and moves. */
export class TreeView {
  private ctx: CanvasRenderingContext2D;
  private size = { w: 0, h: 0, r: 0 };
  private tree: Tree | null = null;
  private view: View = { focus: null, pinned: null, lit: null, found: new Set() };
  private hovered: Leaf | null = null;
  private growth = 1;
  private timer: d3.Timer | null = null;
  private finder: d3.Delaunay<Leaf> | null = null;
  private burst: { leaf: Leaf; t: number; timer: d3.Timer } | null = null;
  private stop = new AbortController();
  private resize: ResizeObserver;
  private calm = matchMedia("(prefers-reduced-motion: reduce)");

  constructor(private canvas: HTMLCanvasElement, private tip: HTMLElement, private choose: (leaf: Leaf | null) => void) {
    this.ctx = canvas.getContext("2d")!;
    const { signal } = this.stop;
    canvas.addEventListener("pointermove", (event) => this.hover(this.leafAt(event)), { signal });
    canvas.addEventListener("pointerleave", () => this.hover(null), { signal });
    canvas.addEventListener("click", (event) => this.choose(this.leafAt(event)), { signal });
    canvas.addEventListener("keydown", (event) => this.key(event), { signal });
    this.resize = new ResizeObserver(() => {
      this.measure();
      if (this.tree) { this.size.r = this.radius(); this.move(false); }
    });
    this.resize.observe(canvas);
  }

  destroy() {
    this.stop.abort();
    this.resize.disconnect();
    this.timer?.stop();
    this.burst?.timer.stop();
  }

  /** Shows a tree. A new one grows from the middle; otherwise branches open in place. */
  show(tree: Tree, view: View) {
    const grow = tree !== this.tree;
    const moved = grow || view.focus !== this.view.focus;
    this.tree = tree;
    this.view = view;
    if (grow) {
      this.hover(null);
      this.burst?.timer.stop();
      this.burst = null;
      this.measure();
      this.size.r = this.radius();
    }
    if (moved) this.move(grow);
    else if (!this.timer) this.draw();
  }

  celebrate(speciesId: string) {
    const leaf = this.tree?.leaves.find((entry) => entry.species.id === speciesId);
    if (!leaf || this.calm.matches) return;
    this.burst?.timer.stop();
    const burst = { leaf, t: 0, timer: d3.timer((elapsed) => {
      burst.t = Math.min(1, elapsed / 1100);
      if (burst.t === 1) { this.burst = null; burst.timer.stop(); }
      if (!this.timer) this.draw(); // The tree redraws itself while it is moving.
    }) };
    this.burst = burst;
  }

  /* ---------- movement ---------- */

  private measure() {
    const box = this.canvas.getBoundingClientRect();
    const ratio = Math.min(devicePixelRatio || 1, 2);
    this.canvas.width = box.width * ratio;
    this.canvas.height = box.height * ratio;
    this.ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    this.size = { w: box.width, h: box.height, r: this.size.r };
  }

  private radius() {
    const { w, h } = this.size;
    const half = Math.min(w, h) / 2;
    if (w < 520) return Math.max(10, half - 14);
    return this.view.focus ? half - 165 : Math.min(half - 66, w / 2 - 128);
  }

  private move(grow: boolean) {
    this.timer?.stop();
    this.finder = null;
    const tree = this.tree!;
    const r0 = this.size.r;
    const r1 = this.radius();
    arrange(tree, this.view.focus, r1);
    const starts = tree.nodes.map((n) => (grow || !n.now ? n.target : n.now));
    const step = (t: number) => {
      const e = d3.easeCubicInOut(t);
      this.size.r = grow ? r1 : r0 + (r1 - r0) * e;
      tree.nodes.forEach((n, i) => { n.now = { a: starts[i]!.a + (n.target.a - starts[i]!.a) * e, r: starts[i]!.r + (n.target.r - starts[i]!.r) * e }; });
      this.growth = grow ? t : 1;
      this.draw();
    };
    const settle = () => {
      this.timer = null;
      this.finder = d3.Delaunay.from(tree.leaves, (n) => this.point(n.at.a, n.at.r)[0], (n) => this.point(n.at.a, n.at.r)[1]);
      this.draw();
    };
    const duration = this.calm.matches ? 0 : grow ? 1900 : 900;
    if (!duration) { this.timer = null; step(1); return settle(); }
    this.timer = d3.timer((elapsed) => {
      const t = Math.min(1, elapsed / duration);
      step(t);
      if (t === 1) { this.timer?.stop(); settle(); }
    });
    step(0);
  }

  /* ---------- pointing ---------- */

  private hover(leaf: Leaf | null) {
    if (leaf === this.hovered) return;
    this.hovered = leaf;
    this.tip.hidden = !leaf;
    if (leaf) {
      const [x, y] = this.point(leaf.at.a, leaf.at.r);
      this.tip.textContent = titleOf(leaf.species);
      const half = this.tip.offsetWidth / 2;
      this.tip.style.left = `${Math.max(half, Math.min(this.size.w - half, x))}px`;
      this.tip.style.top = `${Math.max(this.tip.offsetHeight + 14, y)}px`;
    }
    this.draw();
  }

  private leafAt(event: MouseEvent): Leaf | null {
    if (!this.finder || !this.tree?.leaves.length) return null;
    const [x, y] = d3.pointer(event, this.canvas);
    const leaf = this.tree.leaves[this.finder.find(x, y)]!;
    const [lx, ly] = this.point(leaf.at.a, leaf.at.r);
    return Math.hypot(lx - x, ly - y) < 26 ? leaf : null;
  }

  private key(event: KeyboardEvent) {
    if (!this.tree) return;
    const { focus, pinned } = this.view;
    const leaves = focus ? this.tree.leaves.filter((n) => n.group.id === focus) : this.tree.leaves;
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (step && this.finder && leaves.length) {
      event.preventDefault();
      const from = this.hovered ?? pinned;
      const at = from ? leaves.indexOf(from) : -1;
      this.hover(leaves[at < 0 ? 0 : (at + step + leaves.length) % leaves.length]!);
    } else if (event.key === "Enter" && this.hovered) this.choose(this.hovered);
    else if (event.key === "Escape") { this.hover(null); this.choose(null); }
  }

  /* ---------- drawing ---------- */

  private point(a: number, r: number): [number, number] {
    const { w, h, r: radius } = this.size;
    return [w / 2 + Math.cos(a) * r * radius, h / 2 + Math.sin(a) * r * radius];
  }

  private stagger(depth: number) {
    return d3.easeCubicOut(Math.max(0, Math.min(1, (this.growth - (depth - 1) * 0.2) / 0.4)));
  }

  /** Where a node is now: while growing, each branch slides out of its parent. */
  private place(node: TreeNode) {
    const { a, r } = node.now!;
    const p = node.parent;
    const t = p ? this.stagger(node.depth) : 1;
    node.at = p ? { a: p.at.a + (a - p.at.a) * (p.depth ? t : 1), r: p.at.r + (r - p.at.r) * t } : { a, r };
    for (const child of node.children) this.place(child);
  }

  private branch(node: TreeNode) {
    const parent = node.parent!;
    const mid = (parent.at.r + node.at.r) / 2;
    this.ctx.moveTo(...this.point(parent.at.a, parent.at.r));
    this.ctx.bezierCurveTo(...this.point(parent.depth ? parent.at.a : node.at.a, mid), ...this.point(node.at.a, mid), ...this.point(node.at.a, node.at.r));
  }

  private draw() {
    const { tree, ctx } = this;
    if (!tree?.root.now) return;
    const { focus, lit, pinned, found } = this.view;
    this.place(tree.root);
    ctx.clearRect(0, 0, this.size.w, this.size.h);
    ctx.lineCap = "round";
    const active = this.hovered ?? pinned;

    for (const g of tree.root.children) {
      const quiet = focus && focus !== g.key;
      const byDepth: TreeNode[][] = [[], [], [], []];
      (function collect(n: TreeNode) { byDepth[n.depth - 1]!.push(n); n.children.forEach(collect); })(g);
      // Great Smoky Mountains lists 11,000 insects. Twigs far thinner than a pixel only cover each other, so some are left out.
      const every = Math.ceil(0.2 / g.leafRoom);
      const twigs = every > 1 ? byDepth[2]!.flatMap((family) => family.children.filter((_, i) => i % every === 0)) : byDepth[3]!;
      ctx.strokeStyle = g.group.color;
      byDepth.forEach((nodes, i) => {
        const leafy = i === 3;
        ctx.globalAlpha = (quiet ? 0.35 : 1) * (leafy ? (g.leafRoom > 4 ? 0.5 : 0.2) : 0.85) * (lit ? 0.45 : active ? 0.7 : 1);
        // Branch thickness follows how many leaves it carries.
        for (const [width, same] of d3.group(leafy ? twigs : nodes, (n) => (leafy ? 0.8 : Math.max(1, Math.round(Math.sqrt(n.leaves) * 0.42))))) {
          ctx.lineWidth = Math.min(width, 14);
          ctx.beginPath();
          for (const n of same) this.branch(n);
          ctx.stroke();
        }
      });
      const radius = Math.max(g.leafSize, Math.min(5, g.leafRoom * 0.42)) * this.stagger(4);
      ctx.fillStyle = g.group.color;
      ctx.globalAlpha = (quiet ? 0.45 : 1) * (lit ? 0.28 : active ? 0.8 : 1);
      ctx.beginPath();
      for (const leaf of byDepth[3]!) {
        const [x, y] = this.point(leaf.at.a, leaf.at.r);
        if (radius < 1.2) { ctx.rect(x - radius, y - radius, radius * 2, radius * 2); continue; } // Too small to look round, and much quicker.
        ctx.moveTo(x + radius, y);
        ctx.arc(x, y, radius, 0, 7);
      }
      ctx.fill();
      if (lit) {
        ctx.globalAlpha = 1;
        for (const leaf of byDepth[3]!) if (lit(leaf.species!)) this.dot(leaf, Math.max(3.5, radius + 1), g.group.color, SUN);
      }
    }
    ctx.globalAlpha = 1;
    if (found.size) for (const leaf of tree.leaves) if (found.has(leaf.species.id)) this.dot(leaf, 5.5 * this.stagger(4), SUN, GROUND);
    if (active) this.lineage(active, found.has(active.species.id));
    if (this.burst) this.petals(this.burst);
    if (this.growth === 1 && !this.timer) this.labels(active);
  }

  /** A puff of leaves where something was just found. */
  private petals({ leaf, t }: { leaf: Leaf; t: number }) {
    const { ctx } = this;
    const [x, y] = this.point(leaf.at.a, leaf.at.r);
    const out = d3.easeCubicOut(t);
    for (let i = 0; i < 18; i++) {
      const turn = i * 2.4;
      const far = out * (38 + (i % 5) * 16);
      ctx.save();
      ctx.translate(x + Math.cos(turn) * far, y + Math.sin(turn) * far + t * t * 26);
      ctx.rotate(turn + t * 4);
      ctx.globalAlpha = 1 - t * t;
      ctx.fillStyle = i % 3 ? SUN : leaf.group.color;
      ctx.beginPath();
      ctx.ellipse(0, 0, 8, 3.6, 0, 0, 7);
      ctx.fill();
      ctx.restore();
    }
  }

  private dot(leaf: TreeNode, radius: number, fill: string, ring: string) {
    const { ctx } = this;
    ctx.beginPath();
    ctx.arc(...this.point(leaf.at.a, leaf.at.r), radius, 0, 7);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = ring;
    ctx.stroke();
  }

  /** Lights the path from the middle of the tree out to one leaf. */
  private lineage(leaf: Leaf, found: boolean) {
    const { ctx } = this;
    for (const [color, extra] of [[GROUND, 5], [INK, 0]] as const) {
      ctx.strokeStyle = color;
      for (let n: TreeNode = leaf; n.parent; n = n.parent) {
        ctx.lineWidth = 6.5 - n.depth * 1.1 + extra;
        ctx.beginPath();
        this.branch(n);
        ctx.stroke();
      }
    }
    this.dot(leaf, 7, found ? SUN : leaf.group.color, INK);
  }

  private outward(text: string, a: number, r: number, font: string, color: string) {
    const { ctx } = this;
    const flip = Math.cos(a) < 0;
    ctx.save();
    ctx.translate(...this.point(a, r));
    ctx.rotate(flip ? a + Math.PI : a);
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.textAlign = flip ? "right" : "left";
    ctx.textBaseline = "middle";
    ctx.fillText(text, 0, 0);
    ctx.restore();
  }

  private labels(active: Leaf | null) {
    const { ctx, size } = this;
    const { root } = this.tree!;
    if (size.w < 520) return; // On a phone the branch buttons name the colours.
    const g = root.children.find((n) => n.key === this.view.focus);
    if (!g) {
      ctx.textBaseline = "middle";
      for (const branch of root.children) {
        const a = (branch.span[0] + branch.span[1]) / 2;
        const [x, y] = this.point(a, 1 + 20 / size.r);
        const side = Math.cos(a);
        ctx.textAlign = side > 0.25 ? "left" : side < -0.25 ? "right" : "center";
        const lift = Math.abs(side) <= 0.25 ? Math.sign(Math.sin(a)) * 8 : 0;
        ctx.font = `400 24px ${POSTER}`;
        ctx.fillStyle = INK;
        const words = branch.group.name.split(" and ");
        const lines = words.length > 1 ? [`${words[0]} and`, words[1]!] : words;
        const top = y + lift - (Math.sin(a) < -0.9 ? (lines.length - 1) * 23 : ((lines.length - 1) * 23) / 2);
        lines.forEach((line, i) => ctx.fillText(line, x, top + i * 23));
      }
      return;
    }
    if (g.leafRoom >= 11) {
      for (const o of g.children) for (const f of o.children) for (const leaf of f.children) {
        const on = leaf === active;
        this.outward(clip(titleOf(leaf.species!), 24), leaf.at.a, 1 + 12 / size.r, `${on ? 700 : 400} 13px ${TEXT}`, on ? SUN : INK);
      }
      return;
    }
    let last = -Infinity;
    for (const o of g.children) {
      if (o.at.a - last < 17 / size.r) continue;
      last = o.at.a;
      this.outward(clip(orderName(o.order), 27), o.at.a, 1 + 14 / size.r, `400 15px ${TEXT}`, INK);
    }
  }
}

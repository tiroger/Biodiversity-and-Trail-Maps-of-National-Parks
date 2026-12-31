import type { LifeSpecies } from "@parks/core/life";
import * as d3 from "d3";

import { orderName, titleOf } from "./life-names";
import type { Leaf, Tree, TreeNode } from "./tree-layout";
import { arrange } from "./tree-layout";

const INK = "#f7fafc";
const SUN = "#ffd34e";
const POSTER = '"Archivo Variable", sans-serif';
const TEXT = '"Atkinson Hyperlegible Next Variable", sans-serif';
const clip = (text: string, length: number) => (text.length > length ? `${text.slice(0, length - 1).trimEnd()}…` : text);

type Word = { text: string; x: number; y: number; turn: number; font: string; color: string; align: CanvasTextAlign };
export type View = { focus: string | null; pinned: Leaf | null; lit: ((species: LifeSpecies) => boolean) | null; found: Set<string> };

/** Draws one tree on a canvas. React decides what is chosen; this decides how it looks and moves. */
export class TreeView {
  private ctx: CanvasRenderingContext2D;
  private size = { w: 0, h: 0, r: 0 };
  private tree: Tree | null = null;
  private view: View = { focus: null, pinned: null, lit: null, found: new Set() };
  private hovered: Leaf | null = null;
  /** The page's own colour, which changes from park to park. */
  private ground = "#14202c";
  private growth = 1;
  /** The size the tree is on its way to. */
  private goal = 0;
  /** How far each change of light has come, from 0 to 1. */
  private mood = { names: 0, lit: 0, active: 0 };
  private moods: d3.Timer | null = null;
  /** The last lights, which are still there while they go out. */
  private lights: View["lit"] = null;
  /** How far each branch has stepped back for the open one. */
  private back = new Map<string, number>();
  private words: Word[] = [];
  /** What was drawn before the tree changed, on its way out. */
  private old: { words: Word[]; picture: HTMLCanvasElement | null; at: number } | null = null;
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
      const { w, h } = this.size;
      const box = canvas.getBoundingClientRect();
      if (!box.width || (box.width === w && box.height === h)) return;
      this.measure();
      if (this.tree) this.refit();
    });
    this.resize.observe(canvas);
  }

  destroy() {
    this.stop.abort();
    this.resize.disconnect();
    this.timer?.stop();
    this.moods?.stop();
    this.burst?.timer.stop();
  }

  /** Shows a tree. A new one grows from the middle; otherwise branches open in place. */
  show(tree: Tree, view: View) {
    const grow = tree !== this.tree;
    const moved = grow || view.focus !== this.view.focus;
    if (moved && this.tree && !this.calm.matches) this.old = { words: this.mood.names ? this.words : [], picture: grow ? this.copy() : null, at: performance.now() };
    this.tree = tree;
    this.view = view;
    if (view.lit) this.lights = view.lit;
    if (grow) {
      this.back.clear();
      this.hover(null);
      this.burst?.timer.stop();
      this.burst = null;
      this.measure();
      this.size.r = this.radius();
    }
    if (moved) this.move(grow);
    else if (!this.timer) this.draw();
    this.light();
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

  private copy() {
    const copy = document.createElement("canvas");
    copy.width = this.canvas.width;
    copy.height = this.canvas.height;
    if (copy.width && copy.height) copy.getContext("2d")!.drawImage(this.canvas, 0, 0);
    return copy;
  }

  /** Moves the lights and the names a little closer to how they should be, until they are there. */
  private light() {
    if (this.moods) return;
    let last = 0;
    const step = (elapsed: number) => {
      const { mood } = this;
      const by = this.calm.matches ? 1 : (elapsed - last) / 220;
      last = elapsed;
      const near = (now: number, goal: number) => (now < goal ? Math.min(goal, now + by) : Math.max(goal, now - by));
      const still = this.growth === 1 && !this.timer;
      const next = { names: still ? near(mood.names, 1) : 0, lit: near(mood.lit, this.view.lit ? 1 : 0), active: near(mood.active, this.hovered ?? this.view.pinned ? 1 : 0) };
      const same = next.names === mood.names && next.lit === mood.lit && next.active === mood.active;
      this.mood = next;
      if (!same && !this.timer) this.draw();
      if (same && still) { this.moods?.stop(); this.moods = null; }
      return same;
    };
    if (this.calm.matches && !this.timer) { step(0); return; }
    this.moods = d3.timer(step);
  }

  private radius() {
    const { w, h } = this.size;
    const half = Math.min(w, h) / 2;
    if (w < 520) return Math.max(10, half - 14);
    return this.view.focus ? half - 165 : Math.min(half - 66, w / 2 - 128);
  }

  /** The names around an open branch: every leaf if there is room, or else its larger parts. */
  private names(r: number): { node: TreeNode; text: string; gap: number; font: string }[] {
    const g = this.tree!.root.children.find((n) => n.key === this.view.focus);
    if (!g) return [];
    if (g.leafRoom >= 11) return g.children.flatMap((o) => o.children).flatMap((f) => f.children).map((node) => ({ node, text: clip(titleOf(node.species!), 24), gap: 12, font: `400 13px ${TEXT}` }));
    let last = -Infinity;
    return g.children.flatMap((node) => {
      if (node.target.a - last < 17 / r) return [];
      last = node.target.a;
      return [{ node, text: clip(orderName(node.order), 27), gap: 14, font: `400 15px ${TEXT}` }];
    });
  }

  /** The largest circle whose names still fit on the canvas. */
  private roomiest(r: number) {
    const { w, h } = this.size;
    let most = Math.min(w, h) / 2 - 14;
    for (const { node, text, gap, font } of this.names(r)) {
      this.ctx.font = font;
      const long = this.ctx.measureText(text).width + gap + 6;
      const [across, down] = [Math.abs(Math.cos(node.target.a)), Math.abs(Math.sin(node.target.a))];
      // Half a line of text sticks out to the side.
      most = Math.min(most, (w / 2 - 9 * down) / Math.max(across, 0.01) - long, (h / 2 - 9 * across) / Math.max(down, 0.01) - long);
    }
    return Math.max(r, most);
  }

  /** Decides where everything belongs at this size. */
  private plan() {
    const tree = this.tree!;
    let r1 = this.radius();
    arrange(tree, this.view.focus, r1);
    if (this.view.focus && this.size.w >= 520) {
      r1 = this.roomiest(r1);
      arrange(tree, this.view.focus, r1);
      // A bigger circle can have room for more names, so it is measured again.
      const fits = this.roomiest(this.radius());
      if (fits < r1) arrange(tree, this.view.focus, (r1 = fits));
    }
    this.goal = r1;
  }

  /** The canvas has a new size. The tree keeps up with it, and goes on with whatever it was doing. */
  private refit() {
    this.old = null;
    this.plan();
    if (this.timer) return this.draw();
    this.size.r = this.goal;
    for (const n of this.tree!.nodes) n.now = n.target;
    this.draw();
    this.find();
  }

  private find() {
    this.finder = d3.Delaunay.from(this.tree!.leaves, (n) => this.point(n.at.a, n.at.r)[0], (n) => this.point(n.at.a, n.at.r)[1]);
  }

  private move(grow: boolean) {
    this.timer?.stop();
    this.finder = null;
    const tree = this.tree!;
    const r0 = this.size.r;
    this.plan();
    const starts = tree.nodes.map((n) => n.now ?? n.target);
    const branches = tree.root.children.map(({ key }) => ({ key, from: this.back.get(key) ?? 0, to: this.view.focus && this.view.focus !== key ? 1 : 0 }));
    const step = (t: number) => {
      const e = d3.easeCubicInOut(t);
      this.size.r = grow ? this.goal : r0 + (this.goal - r0) * e;
      for (const { key, from, to } of branches) this.back.set(key, from + (to - from) * e);
      tree.nodes.forEach((n, i) => { n.now = grow ? n.target : { a: starts[i]!.a + (n.target.a - starts[i]!.a) * e, r: starts[i]!.r + (n.target.r - starts[i]!.r) * e }; });
      this.growth = grow ? t : 1;
      this.draw();
    };
    const settle = () => {
      this.timer = null;
      this.draw();
      this.find();
      this.light();
    };
    const duration = this.calm.matches ? 0 : grow ? 1500 : 800;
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
    if (!this.timer) this.draw();
    this.light();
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
    const { pinned, found } = this.view;
    const { mood } = this;
    const lit = mood.lit ? this.lights : null;
    /** From full strength to the given one, as far as the light has come. */
    const dim = (to: number, by: number) => 1 - (1 - to) * by;
    this.place(tree.root);
    if (!this.timer) this.ground = getComputedStyle(this.canvas).getPropertyValue("--ground") || this.ground;
    ctx.clearRect(0, 0, this.size.w, this.size.h);
    ctx.lineCap = "round";
    const active = this.hovered ?? pinned;

    for (const g of tree.root.children) {
      const back = this.back.get(g.key) ?? 0;
      const shine = (whenLit: number, whenActive: number) => Math.min(dim(whenLit, mood.lit), dim(whenActive, mood.active));
      const byDepth: TreeNode[][] = [[], [], [], []];
      (function collect(n: TreeNode) { byDepth[n.depth - 1]!.push(n); n.children.forEach(collect); })(g);
      // Great Smoky Mountains lists 11,000 insects. Twigs far thinner than a pixel only cover each other, so some are left out.
      const every = Math.ceil(0.2 / g.leafRoom);
      const twigs = every > 1 ? byDepth[2]!.flatMap((family) => family.children.filter((_, i) => i % every === 0)) : byDepth[3]!;
      ctx.strokeStyle = g.group.color;
      byDepth.forEach((nodes, i) => {
        const leafy = i === 3;
        ctx.globalAlpha = dim(0.35, back) * (leafy ? (g.leafRoom > 4 ? 0.5 : 0.2) : 0.85) * shine(0.45, 0.7);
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
      ctx.globalAlpha = dim(0.45, back) * shine(0.28, 0.8);
      ctx.beginPath();
      for (const leaf of byDepth[3]!) {
        const [x, y] = this.point(leaf.at.a, leaf.at.r);
        if (radius < 1.2) { ctx.rect(x - radius, y - radius, radius * 2, radius * 2); continue; } // Too small to look round, and much quicker.
        ctx.moveTo(x + radius, y);
        ctx.arc(x, y, radius, 0, 7);
      }
      ctx.fill();
      if (lit) {
        ctx.globalAlpha = mood.lit;
        for (const leaf of byDepth[3]!) if (lit(leaf.species!)) this.dot(leaf, Math.max(3.5, radius + 1), g.group.color, SUN);
      }
    }
    ctx.globalAlpha = 1;
    if (found.size) for (const leaf of tree.leaves) if (found.has(leaf.species.id)) this.dot(leaf, 5.5 * this.stagger(4), SUN, this.ground);
    if (active) this.lineage(active, found.has(active.species.id));
    if (this.burst) this.petals(this.burst);
    if (this.old) this.leave();
    if (this.growth === 1 && !this.timer) {
      this.words = this.labels(active);
      ctx.globalAlpha = mood.names;
      this.write(this.words);
      ctx.globalAlpha = 1;
    }
  }

  /** What was there before fades where it stood. */
  private leave() {
    const { ctx, old, size } = this;
    const left = 1 - (performance.now() - old!.at) / 220;
    if (left <= 0) { this.old = null; return; }
    ctx.globalAlpha = left;
    if (old!.picture?.width) ctx.drawImage(old!.picture, 0, 0, size.w, size.h);
    else this.write(old!.words);
    ctx.globalAlpha = 1;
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
    for (const [color, extra] of [[this.ground, 5], [INK, 0]] as const) {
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

  private write(words: Word[]) {
    const { ctx } = this;
    ctx.textBaseline = "middle";
    for (const { text, x, y, turn, font, color, align } of words) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(turn);
      ctx.font = font;
      ctx.fillStyle = color;
      ctx.textAlign = align;
      ctx.fillText(text, 0, 0);
      ctx.restore();
    }
  }

  private labels(active: Leaf | null): Word[] {
    const { size } = this;
    const { root } = this.tree!;
    if (size.w < 520) return []; // On a phone the branch buttons name the colours.
    if (!root.children.some((n) => n.key === this.view.focus)) {
      return root.children.flatMap((branch) => {
        const a = (branch.span[0] + branch.span[1]) / 2;
        const [x, y] = this.point(a, 1 + 20 / size.r);
        const side = Math.cos(a);
        const align = side > 0.25 ? "left" : side < -0.25 ? "right" : "center";
        const lift = Math.abs(side) <= 0.25 ? Math.sign(Math.sin(a)) * 8 : 0;
        const words = branch.group.name.split(" and ");
        const lines = words.length > 1 ? [`${words[0]} and`, words[1]!] : words;
        const top = y + lift - (Math.sin(a) < -0.9 ? (lines.length - 1) * 21 : ((lines.length - 1) * 21) / 2);
        return lines.map((text, i): Word => ({ text, x, y: top + i * 21, turn: 0, font: `700 19px ${POSTER}`, color: INK, align }));
      });
    }
    return this.names(size.r).map(({ node, text, gap, font }): Word => {
      const on = node === active;
      const { a } = node.at;
      const flip = Math.cos(a) < 0;
      const [x, y] = this.point(a, 1 + gap / size.r);
      return { text, x, y, turn: flip ? a + Math.PI : a, font: on ? font.replace("400", "700") : font, color: on ? SUN : INK, align: flip ? "right" : "left" };
    });
  }
}

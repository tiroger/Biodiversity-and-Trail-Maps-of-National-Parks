import { arrange, growTree } from "./layout.js";
import { speciesIn } from "./data.js";
import { changeDay, credit, enterPark, foundHere, person, photo, saw, takeBack, today } from "./journal.js";
import { ABUNDANCE, CONSERVATION, GROUPS, NEEDS_PROTECTION, orderName, titleOf } from "./names.js";
import { canSpeak, hush, say } from "./speak.js";

const $ = (id) => document.getElementById(id);
const canvas = $("tree");
const ctx = canvas.getContext("2d");
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const INK = "#f2f6ea";
const SUN = "#ffd34e";
const POSTER = '"Londrina Solid", sans-serif';
const TEXT = '"Atkinson Hyperlegible", sans-serif';

const state = { parks: [], park: null, tree: null, focus: null, light: null, hover: null, pinned: null, growth: 1, found: [], burst: null };
let size = { w: 0, h: 0, r: 0 };
let finder = null;
let timer = null;

const LIGHTS = [
  { id: "protect", name: "Needs protection", test: (s) => NEEDS_PROTECTION.has(s.conservation) },
  { id: "found", name: "Found by you", test: (s) => foundHere().has(s.id) },
  { id: "only", name: "On no other park's list", test: (s) => s.parks.length === 1 },
];
const shortName = (name) => name.replace(/^National Park of /, "").replace(/ National Park( and Preserve)?$/, "");

/* ---------- drawing ---------- */

const point = (a, r) => [size.w / 2 + Math.cos(a) * r * size.r, size.h / 2 + Math.sin(a) * r * size.r];
const stagger = (depth) => d3.easeCubicOut(Math.max(0, Math.min(1, (state.growth - (depth - 1) * 0.2) / 0.4)));

/** Where a node is now: while growing, each branch slides out of its parent. */
function place(node) {
  const { a, r } = node.now;
  const p = node.parent;
  const t = p ? stagger(node.depth) : 1;
  node.at = p ? { a: p.at.a + (a - p.at.a) * (p.depth ? t : 1), r: p.at.r + (r - p.at.r) * t } : { a, r };
  node.children.forEach(place);
}

function branch(node) {
  const from = node.parent.at;
  const mid = (from.r + node.at.r) / 2;
  ctx.moveTo(...point(from.a, from.r));
  ctx.bezierCurveTo(...point(node.parent.depth ? from.a : node.at.a, mid), ...point(node.at.a, mid), ...point(node.at.a, node.at.r));
}

function draw() {
  const { tree, focus, light, hover, pinned } = state;
  if (!tree) return;
  const lit = LIGHTS.find((l) => l.id === light)?.test;
  place(tree.root);
  ctx.clearRect(0, 0, size.w, size.h);
  ctx.lineCap = "round";
  const active = hover ?? pinned;

  for (const g of tree.root.children) {
    const quiet = focus && focus !== g.key;
    const byDepth = [[], [], [], []];
    (function collect(n) { byDepth[n.depth - 1].push(n); n.children.forEach(collect); })(g);
    ctx.strokeStyle = g.group.color;
    byDepth.forEach((nodes, i) => {
      const leafy = i === 3;
      ctx.globalAlpha = (quiet ? 0.35 : 1) * (leafy ? (g.leafRoom > 4 ? 0.5 : 0.2) : 0.85) * (lit ? 0.45 : active ? 0.7 : 1);
      // Branch thickness follows how many leaves it carries.
      for (const [width, sameWidth] of d3.group(nodes, (n) => (leafy ? 0.8 : Math.max(1, Math.round(Math.sqrt(n.leaves) * 0.42))))) {
        ctx.lineWidth = Math.min(width, 14);
        ctx.beginPath();
        sameWidth.forEach(branch);
        ctx.stroke();
      }
    });
    const radius = Math.max(1.5, Math.min(5, g.leafRoom * 0.42)) * stagger(4);
    ctx.fillStyle = g.group.color;
    ctx.globalAlpha = (quiet ? 0.45 : 1) * (lit ? 0.28 : active ? 0.8 : 1);
    ctx.beginPath();
    for (const leaf of byDepth[3]) {
      const [x, y] = point(leaf.at.a, leaf.at.r);
      ctx.moveTo(x + radius, y);
      ctx.arc(x, y, radius, 0, 7);
    }
    ctx.fill();
    if (lit) {
      ctx.globalAlpha = 1;
      for (const leaf of byDepth[3]) if (lit(leaf.species)) dot(leaf, Math.max(3.5, radius + 1), g.group.color, SUN);
    }
  }
  ctx.globalAlpha = 1;
  for (const leaf of state.found) dot(leaf, 5.5 * stagger(4), SUN, "#0f3536");
  if (active) lineage(active);
  if (state.burst) petals(state.burst);
  if (state.growth === 1 && !timer) labels();
}

/** A puff of leaves where something was just found. */
function petals({ leaf, t }) {
  const [x, y] = point(leaf.at.a, leaf.at.r);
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

function celebrate(leaf) {
  if (calm.matches) return;
  state.burst = { leaf, t: 0 };
  const burst = state.burst;
  const flight = d3.timer((elapsed) => {
    if (state.burst !== burst) return flight.stop();
    burst.t = Math.min(1, elapsed / 1100);
    if (burst.t === 1) { state.burst = null; flight.stop(); }
    if (!timer) draw(); // The tree redraws itself while it is moving.
  });
}

function dot(leaf, radius, fill, ring) {
  const [x, y] = point(leaf.at.a, leaf.at.r);
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, 7);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = ring;
  ctx.stroke();
}

/** Lights the path from the middle of the tree out to one leaf. */
function lineage(leaf) {
  for (const [color, extra] of [["#0f3536", 5], [INK, 0]]) {
    ctx.strokeStyle = color;
    for (let n = leaf; n.parent; n = n.parent) {
      ctx.lineWidth = 6.5 - n.depth * 1.1 + extra;
      ctx.beginPath();
      branch(n);
      ctx.stroke();
    }
  }
  dot(leaf, 7, state.found.includes(leaf) ? SUN : leaf.group.color, INK);
}

function outward(text, a, r, font, color) {
  const [x, y] = point(a, r);
  const flip = Math.cos(a) < 0;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(flip ? a + Math.PI : a);
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textAlign = flip ? "right" : "left";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 0, 0);
  ctx.restore();
}

const clip = (text, length) => (text.length > length ? `${text.slice(0, length - 1).trimEnd()}…` : text);

function labels() {
  const { tree, focus } = state;
  if (size.w < 520) return; // On a phone the branch buttons name the colours.
  if (!focus) {
    ctx.textBaseline = "middle";
    for (const g of tree.root.children) {
      const a = (g.span[0] + g.span[1]) / 2;
      const [x, y] = point(a, 1 + 20 / size.r);
      const side = Math.cos(a);
      ctx.textAlign = side > 0.25 ? "left" : side < -0.25 ? "right" : "center";
      const lift = Math.abs(side) <= 0.25 ? Math.sign(Math.sin(a)) * 8 : 0;
      ctx.font = `400 24px ${POSTER}`;
      ctx.fillStyle = INK;
      const words = g.group.name.split(" and ");
      const lines = words.length > 1 ? [`${words[0]} and`, words[1]] : words;
      const top = y + lift - (Math.sin(a) < -0.9 ? (lines.length - 1) * 23 : ((lines.length - 1) * 23) / 2);
      lines.forEach((line, i) => ctx.fillText(line, x, top + i * 23));
    }
    return;
  }
  const g = tree.root.children.find((n) => n.key === focus);
  if (g.leafRoom >= 11) {
    for (const o of g.children) for (const f of o.children) for (const leaf of f.children) {
      const on = leaf === (state.hover ?? state.pinned);
      outward(clip(titleOf(leaf.species), 24), leaf.at.a, 1 + 12 / size.r, `${on ? 700 : 400} 13px ${TEXT}`, on ? SUN : INK);
    }
    return;
  }
  let last = -Infinity;
  for (const o of g.children) {
    const need = 17 / size.r;
    if (o.now.a - last < need) continue;
    last = o.now.a;
    outward(clip(orderName(o.order), 27), o.now.a, 1 + 14 / size.r, `400 15px ${TEXT}`, INK);
  }
}

/* ---------- movement ---------- */

function measure() {
  const box = canvas.getBoundingClientRect();
  const ratio = Math.min(devicePixelRatio || 1, 2);
  canvas.width = box.width * ratio;
  canvas.height = box.height * ratio;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  size = { w: box.width, h: box.height, r: size.r };
}

function radiusFor(focus) {
  const half = Math.min(size.w, size.h) / 2;
  if (size.w < 520) return half - 14;
  return focus ? half - 165 : Math.min(half - 66, size.w / 2 - 128);
}

function settle() {
  timer = null;
  finder = d3.Delaunay.from(state.tree.leaves, (n) => point(n.at.a, n.at.r)[0], (n) => point(n.at.a, n.at.r)[1]);
  draw();
}

/** Moves every node to its place. A new park grows from the middle; a branch opens in place. */
function move({ grow = false } = {}) {
  timer?.stop();
  finder = null;
  const { tree, focus } = state;
  const r0 = size.r || radiusFor(focus);
  const r1 = radiusFor(focus);
  arrange(tree, focus, r1);
  const starts = tree.nodes.map((n) => (grow || !n.now ? n.target : n.now));
  const step = (t) => {
    const e = d3.easeCubicInOut(t);
    size.r = grow ? r1 : r0 + (r1 - r0) * e;
    tree.nodes.forEach((n, i) => {
      n.now = { a: starts[i].a + (n.target.a - starts[i].a) * e, r: starts[i].r + (n.target.r - starts[i].r) * e };
    });
    state.growth = grow ? t : 1;
    draw();
  };
  const duration = calm.matches ? 0 : grow ? 1900 : 900;
  if (!duration) { step(1); return settle(); }
  step(0);
  timer = d3.timer((elapsed) => {
    const t = Math.min(1, elapsed / duration);
    step(t);
    if (t === 1) { timer.stop(); settle(); }
  });
}

/* ---------- panel ---------- */

function button(parent, { pressed, count, label, mark, color, onClick, disabled }) {
  const b = document.createElement("button");
  b.type = "button";
  b.disabled = !!disabled;
  b.setAttribute("aria-pressed", pressed);
  if (color) b.style.setProperty("--c", color);
  const icon = document.createElement("span");
  icon.className = mark;
  const number = document.createElement("span");
  number.className = "count";
  number.textContent = count ? count.toLocaleString() : "none listed";
  b.append(icon, label, number);
  b.addEventListener("click", onClick);
  parent.append(b);
}

function panel() {
  const { tree, focus, light } = state;
  $("groups").replaceChildren();
  button($("groups"), { label: "Whole tree", count: tree.leaves.length, mark: "swatch", color: INK, pressed: !focus, onClick: () => open(null) });
  for (const group of GROUPS) {
    const g = tree.root.children.find((n) => n.key === group.id);
    button($("groups"), { label: group.name, count: g?.leaves ?? 0, mark: "swatch", color: group.color, disabled: !g, pressed: focus === group.id, onClick: () => open(focus === group.id ? null : group.id) });
  }
  $("lights").replaceChildren();
  for (const l of LIGHTS) {
    const count = d3.sum(tree.leaves, (n) => l.test(n.species));
    button($("lights"), { label: l.name, count, mark: "ring", disabled: !count, pressed: light === l.id, onClick: () => { state.light = light === l.id ? null : l.id; panel(); draw(); } });
  }
}

function open(focus) {
  state.focus = focus;
  if (state.pinned && focus && state.pinned.group.id !== focus) pin(null);
  panel();
  move();
}

// The 2019 state outlines run the opposite way round to what D3 expects, which
// would fill everything outside each state instead of the state.
const states = statesData.features.map((state) => {
  const polygons = state.geometry.type === "Polygon" ? [state.geometry.coordinates] : state.geometry.coordinates;
  const coordinates = polygons.map((rings) => (d3.geoArea({ type: "Polygon", coordinates: rings }) > 2 * Math.PI ? rings.map((ring) => [...ring].reverse()) : rings));
  return { type: "Feature", geometry: { type: "MultiPolygon", coordinates } };
});
const usa = d3.geoAlbersUsa().fitExtent([[4, 4], [316, 196]], { type: "FeatureCollection", features: states });

function pin(leaf) {
  hush();
  state.pinned = leaf;
  $("card").hidden = !leaf;
  if (!leaf) return draw();
  const s = leaf.species;
  const here = state.parks.indexOf(state.park);
  $("card").style.setProperty("--c", leaf.group.color);
  $("card-name").textContent = titleOf(s);
  $("card-photo").replaceChildren();
  if (s.picture) $("card-photo").append(photo(leaf, titleOf(s)), credit(s.picture));
  $("card-latin").textContent = s.common ? s.scientific : "Known only by its scientific name in this list";

  const family = leaf.parent;
  const order = family.parent;
  const steps = [
    [leaf.group.name, null],
    [orderName(order.order), order.leaves],
    [`${family.family ?? "Unsorted"} family`, family.leaves],
  ];
  $("card-path").replaceChildren(...steps.map(([name, count], depth) => {
    const li = document.createElement("li");
    li.style.setProperty("--depth", depth);
    li.append(name);
    if (count) {
      const small = document.createElement("small");
      small.textContent = ` ${count} here`;
      li.append(small);
    }
    return li;
  }));
  $("card-facts").textContent = [ABUNDANCE[s.abundance], CONSERVATION[s.conservation]].filter(Boolean).join(" ");

  const others = s.parks.filter((i) => i !== here);
  const say = (text) => { $("card-parks").textContent = text; };
  const summary = others.length
    ? `${s.parks.length} parks have it on their list. Pick a dot to follow it there.`
    : "No other park has it on its list.";
  say(summary);

  const map = d3.select("#card-map");
  map.selectAll("*").remove();
  map.append("g").selectAll("path").data(states).join("path").attr("d", d3.geoPath(usa));
  const spots = state.parks.map((park, i) => ({ park, i, xy: usa([park.longitude, park.latitude]) })).filter((d) => d.xy);
  const has = new Set(s.parks);
  const kind = (d) => (d.i === here ? "here" : has.has(d.i) ? "has" : "elsewhere");
  map.append("g").selectAll("circle").data(d3.sort(spots, (d) => (d.i === here ? 2 : has.has(d.i) ? 1 : 0))).join("circle")
    .attr("class", kind).attr("r", (d) => ({ here: 6.5, has: 5, elsewhere: 2 })[kind(d)]).attr("cx", (d) => d.xy[0]).attr("cy", (d) => d.xy[1]);
  map.append("g").selectAll("circle").data(spots.filter((d) => has.has(d.i) && d.i !== here)).join("circle")
    .attr("class", "hit").attr("r", 11).attr("cx", (d) => d.xy[0]).attr("cy", (d) => d.xy[1])
    .attr("tabindex", 0).attr("role", "button").attr("aria-label", (d) => `Follow it to ${shortName(d.park.name)}`)
    .on("pointerenter focus", (_, d) => say(shortName(d.park.name)))
    .on("pointerleave blur", () => say(summary))
    .on("click", (_, d) => load(d.park.id, s))
    .on("keydown", (event, d) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); load(d.park.id, s); } });
  showFind();
  draw();
  if (person()?.read_aloud) read(leaf);
}

function showList() {
  if (!$("list").open) return;
  const cell = (text) => Object.assign(document.createElement("td"), { textContent: text });
  document.querySelector("#list tbody").replaceChildren(...state.tree.leaves.map(({ species: s }) => {
    const row = document.createElement("tr");
    row.append(cell(s.common ?? ""), cell(s.scientific), cell(s.family ?? ""), cell(s.abundance === "unknown" ? "Not recorded" : s.abundance), cell(s.parks.length));
    return row;
  }));
}

/* ---------- photos and reading aloud ---------- */

function showPhoto(index) {
  const { photos } = state.park;
  $("photo").hidden = !photos.length;
  if (!photos.length) return;
  state.photo = index % photos.length;
  const { url, alt, credit } = photos[state.photo];
  $("photo-image").removeAttribute("src"); // Do not leave the last park's photo up while this one loads.
  $("photo-image").src = `${url}?width=800&quality=85`; // The originals are several megabytes each.
  $("photo-image").alt = alt;
  $("next-photo").disabled = photos.length < 2;
  $("next-photo").title = photos.length < 2 ? "" : "Show another photo";
  $("photo-text").textContent = alt;
  $("photo-credit").textContent = `Photo: ${credit.replace(/^NPS Photo( by )?/i, (_, by) => (by ? "NPS / " : "NPS"))}`;
}

function readingDone() {
  $("read").setAttribute("aria-pressed", false);
  $("read").textContent = "Read it to me";
}

/** Reads the card in short sentences, for children who are not reading yet. */
function read(leaf) {
  const s = leaf.species;
  const order = leaf.parent.parent.order;
  const others = s.parks.length - 1;
  say([
    `${titleOf(s)}.`,
    `Look for it with the ${leaf.group.name.toLowerCase()}.`,
    order && orderName(order) !== order ? `Its branch is ${orderName(order).replace(/ and kin$/, " and their relatives")}.` : "",
    $("card-facts").textContent,
    others ? `${others === 1 ? "One other park has" : `${others} other parks have`} it too.` : "No other park has it on its list.",
  ].filter(Boolean).join(" "), readingDone);
  $("read").setAttribute("aria-pressed", true);
  $("read").textContent = "Stop reading";
}

$("read").hidden = !canSpeak;
$("read").addEventListener("click", () => ($("read").getAttribute("aria-pressed") === "true" ? hush() : read(state.pinned)));
$("next-photo").addEventListener("click", () => showPhoto(state.photo + 1));

/* ---------- finds ---------- */

function showFind() {
  const leaf = state.pinned;
  if (!leaf) return;
  const sighting = foundHere().get(leaf.species.id);
  $("saw").hidden = !!sighting;
  $("seen").hidden = !sighting;
  if (!sighting) return;
  $("seen-by").textContent = `${person().nickname} found it here on`;
  $("seen-on").value = sighting.on;
  $("seen-on").max = today();
}

function findsChanged() {
  const found = foundHere();
  state.found = state.tree.leaves.filter((leaf) => found.has(leaf.species.id));
  if (state.light === "found" && !found.size) state.light = null;
  panel();
  showFind();
  if (!timer) draw();
}

$("saw").addEventListener("click", () => saw(state.pinned));
$("take-back").addEventListener("click", () => { takeBack(foundHere().get(state.pinned.species.id)); $("saw").focus(); });
$("seen-on").addEventListener("change", (event) => changeDay(foundHere().get(state.pinned.species.id), event.target.value));

/* ---------- pointing ---------- */

function hover(leaf) {
  if (leaf === state.hover) return;
  state.hover = leaf;
  const tip = $("tip");
  tip.hidden = !leaf;
  if (leaf) {
    const [x, y] = point(leaf.at.a, leaf.at.r);
    tip.textContent = titleOf(leaf.species);
    const half = tip.offsetWidth / 2;
    tip.style.left = `${Math.max(half, Math.min(size.w - half, x))}px`;
    tip.style.top = `${Math.max(tip.offsetHeight + 14, y)}px`;
  }
  draw();
}

function leafAt(event) {
  if (!finder) return null;
  const [x, y] = d3.pointer(event, canvas);
  const leaf = state.tree.leaves[finder.find(x, y)];
  const [lx, ly] = point(leaf.at.a, leaf.at.r);
  return Math.hypot(lx - x, ly - y) < 26 ? leaf : null;
}

canvas.addEventListener("pointermove", (event) => hover(leafAt(event)));
canvas.addEventListener("pointerleave", () => hover(null));
canvas.addEventListener("click", (event) => pin(leafAt(event)));
canvas.addEventListener("keydown", (event) => {
  const leaves = state.focus ? state.tree.leaves.filter((n) => n.group.id === state.focus) : state.tree.leaves;
  const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
  if (step && finder) {
    event.preventDefault();
    const at = leaves.indexOf(state.hover ?? state.pinned);
    hover(leaves[at < 0 ? 0 : (at + step + leaves.length) % leaves.length]);
  } else if (event.key === "Enter" && state.hover) pin(state.hover);
  else if (event.key === "Escape") { hover(null); pin(null); }
});

function show(leaf) {
  hover(null);
  state.focus = leaf.group.id;
  panel();
  pin(leaf);
  move();
}

$("surprise").addEventListener("click", () => {
  const animals = state.tree.leaves.filter((n) => n.species.common && !["plants", "fungi"].includes(n.group.id) && n !== state.pinned);
  // Choose a branch first, so a park's hundreds of birds do not win every time.
  const branches = [...d3.group(animals, (n) => n.group.id).values()];
  const pick = (list) => list[Math.floor(Math.random() * list.length)];
  if (branches.length) show(pick(pick(branches)));
});
$("search").addEventListener("change", (event) => {
  const text = event.target.value.trim().toLowerCase();
  if (!text) return;
  const names = (n) => [n.species.common, n.species.scientific].filter(Boolean).map((name) => name.toLowerCase());
  const leaf = state.tree.leaves.find((n) => names(n).includes(text)) ?? state.tree.leaves.find((n) => names(n).some((name) => name.includes(text)));
  event.target.setCustomValidity(leaf ? "" : `Nothing called "${event.target.value}" is on this park's list.`);
  event.target.reportValidity();
  if (leaf) { event.target.value = ""; show(leaf); }
});
$("search").addEventListener("input", (event) => event.target.setCustomValidity(""));
$("list").addEventListener("toggle", showList);
$("park").addEventListener("change", (event) => load(event.target.value));

/* ---------- loading ---------- */

async function load(id, follow = null) {
  const species = await speciesIn(id);
  hover(null);
  state.park = state.parks.find((park) => park.id === id);
  state.tree = growTree(species);
  const name = shortName(state.park.name);
  $("park").value = id;
  $("park-title").textContent = name;
  document.title = `${name}: tree of life`;
  $("intro").textContent = `${species.length.toLocaleString()} kinds of living things are on this park's list. Every leaf is one of them.`;
  canvas.setAttribute("aria-label", `Tree of life for ${name} with ${species.length.toLocaleString()} leaves`);
  $("names").replaceChildren(...state.tree.leaves.filter((n) => n.species.common).map((n) => new Option(n.species.common)));
  history.replaceState(null, "", `#${id}`);

  showPhoto(0);
  const same = follow && state.tree.leaves.find((n) => n.group.id === follow.group && titleOf(n.species) === titleOf(follow));
  state.focus = same ? same.group.id : null;
  state.light = null;
  state.pinned = null;
  state.found = [];
  state.burst = null;
  panel();
  size.r = radiusFor(state.focus);
  move({ grow: true });
  pin(same || null);
  enterPark({
    park: state.park, leaves: state.tree.leaves, changed: findsChanged, celebrate, calm: () => calm.matches,
    show: (leaf) => { show(leaf); $(matchMedia("(max-width: 60rem)").matches ? "card" : "stage").scrollIntoView({ behavior: calm.matches ? "auto" : "smooth" }); },
  });
  showList();
}

const response = await fetch("/data/build/life/parks.json");
if (!response.ok) {
  $("intro").textContent = "The tree data has not been built yet. Run: npm run prototype:tree";
} else {
  state.parks = await response.json();
  $("park").append(...state.parks.map((park) => new Option(park.name, park.id)));
  await document.fonts.load(`400 24px ${POSTER}`);
  await document.fonts.load(`400 13px ${TEXT}`);
  measure();
  new ResizeObserver(() => { measure(); if (state.tree) { size.r = radiusFor(state.focus); move(); } }).observe($("stage"));
  const wanted = location.hash.slice(1);
  await load(state.parks.some((park) => park.id === wanted) ? wanted : "yell");
}

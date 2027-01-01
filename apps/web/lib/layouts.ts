import "server-only";
import type { ParkCard } from "@parks/core/site";
import * as d3 from "d3";
import type { Feature, FeatureCollection, Geometry } from "geojson";
import { feature } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";
import atlas from "us-atlas/states-10m.json";

import { stateCode } from "./format";
import { FRAME, settle, type Spot, tidy } from "./settle";

/** The three ways the front page arranges the same 64 parks, worked out once at build time. */
export type Layout = { map: Spot; size: Spot; age: Spot; /** The room its state takes on the map. */ state: Spot };

const topology = atlas as unknown as Topology<{ states: GeometryCollection<{ name: string }> }>;
const states = feature(topology, topology.objects.states) as FeatureCollection<Geometry, { name: string }>;
const FAR = { npsa: "American Samoa", viis: "United States Virgin Islands" } as const;
const near = states.features.filter((state) => !["American Samoa", "United States Virgin Islands", "Guam", "Commonwealth of the Northern Mariana Islands", "Puerto Rico"].includes(state.properties.name));
const round = (path: string | null) => (path ?? "").replace(/\d+\.\d+/g, (n) => String(Math.round(Number(n) * 10) / 10));

function usa(width: number, height: number, padding: number) {
  return d3.geoAlbersUsa().fitExtent([[padding, padding], [width - padding, height - padding]], { type: "FeatureCollection", features: near });
}

/** Keeps only American Samoa's largest island, because the others are so far away that it would shrink to a dot. */
function mainIslands(state: Feature<Geometry>): Feature {
  if (state.geometry.type !== "MultiPolygon") return state;
  const coordinates = state.geometry.coordinates.filter((polygon) => {
    const [longitude, latitude] = d3.geoCentroid({ type: "Polygon", coordinates: polygon });
    return latitude > 0 || (latitude < -14 && longitude < -170);
  });
  return { ...state, geometry: { type: "MultiPolygon", coordinates } };
}

/** The two parks outside the usual map of the states get small maps of their own. */
function insets(width: number, height: number) {
  const box = width * 0.085;
  return Object.entries(FAR).map(([id, name], i) => {
    const x = id === "npsa" ? width * 0.63 : width - box - width * 0.012; // American Samoa goes in the Gulf, where the map is empty.
    const y = height - box - height * 0.02;
    const land = mainIslands(states.features.find((state) => state.properties.name === name)!);
    const projection = d3.geoMercator().fitExtent([[x + box * 0.1, y + box * 0.1], [x + box * 0.9, y + box * 0.9]], land);
    return { id, name: i === 0 ? "American Samoa" : "Virgin Islands", x, y, box, path: round(d3.geoPath(projection)(land)), projection };
  });
}

export function landMap(width: number, height: number, padding: number) {
  const projection = usa(width, height, padding);
  const far = insets(width, height);
  const place = (park: { id: string; latitude: number; longitude: number }) => {
    const [x, y] = (far.find((inset) => inset.id === park.id)?.projection ?? projection)([park.longitude, park.latitude])!;
    return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 };
  };
  const borders = d3.geoPath(projection)({ type: "FeatureCollection", features: near });
  return { land: round(borders), insets: far.map(({ id, name, x, y, box, path }) => ({ id, name, x, y, box, path })), place };
}

const SIDE = 37;

/** Every tile's area is its park's share of all the parkland. Parks smaller than this share are drawn at it. */
const SMALLEST = 0.0022;
function bySize(parks: ParkCard[]): Spot[] {
  const least = d3.sum(parks, (park) => park.acres) * SMALLEST;
  type Leaf = { i: number; acres: number };
  const root = d3.hierarchy<{ children?: Leaf[] } | Leaf>({ children: parks.map(({ acres }, i) => ({ i, acres })) })
    .sum((leaf) => ("acres" in leaf ? Math.max(leaf.acres, least) : 0)).sort((a, b) => b.value! - a.value!);
  const spots: Spot[] = [];
  for (const { data, x0, y0, x1, y1 } of d3.treemap<{ children?: Leaf[] } | Leaf>().size([FRAME.width, FRAME.height])(root).leaves()) {
    spots[(data as Leaf).i] = { x: tidy(x0), y: tidy(y0), w: tidy(x1 - x0), h: tidy(y1 - y0) };
  }
  return spots;
}

const FIRST_DECADE = 1870;
const LAST_DECADE = 2020;
const FOOT = 30;
/** One tower for every ten years, built from the parks of those years, oldest at the bottom. */
function byAge(parks: ParkCard[]): { spots: Spot[]; decades: { name: string; x: number }[] } {
  const decade = (park: ParkCard) => Math.floor(Number(park.established_on.slice(0, 4)) / 10) * 10;
  const column = FRAME.width / ((LAST_DECADE - FIRST_DECADE) / 10 + 1);
  const towers = d3.group(d3.sort(d3.range(parks.length), (i) => parks[i]!.established_on), (i) => decade(parks[i]!));
  const side = Math.min(column - 2, (FRAME.height - FOOT) / d3.max(towers.values(), (tower) => tower.length)!);
  const left = (year: number) => ((year - FIRST_DECADE) / 10) * column;
  const spots: Spot[] = [];
  for (const [year, tower] of towers) tower.forEach((i, floor) => {
    spots[i] = { x: tidy(left(year) + (column - side) / 2), y: tidy(FRAME.height - FOOT - side * (floor + 1)), w: tidy(side), h: tidy(side) };
  });
  return { spots, decades: d3.range(FIRST_DECADE, LAST_DECADE + 1, 10).map((year) => ({ name: `${year}s`, x: tidy(left(year) + column / 2) })) };
}

export function parkLayouts(parks: ParkCard[]) {
  const { insets: far, place } = landMap(FRAME.width, FRAME.height, 14);
  const map = settle(parks.map(place), SIDE, 2);
  const size = bySize(parks);
  const { spots: age, decades } = byAge(parks);
  const projection = usa(FRAME.width, FRAME.height, 14);
  const outline = d3.geoPath(projection);
  const stateOf = (park: ParkCard): Spot => {
    const inset = far.find(({ id }) => id === park.id);
    if (inset) return { x: inset.x, y: inset.y, w: inset.box, h: inset.box };
    const state = near.find((entry) => d3.geoContains(entry, [park.longitude, park.latitude])) ?? near.find((entry) => stateCode(entry.properties.name) === park.states[0])!;
    const [[left, top], [right, bottom]] = outline.bounds(state);
    return { x: tidy(left), y: tidy(top), w: tidy(right - left), h: tidy(bottom - top) };
  };
  const lands = near.map((state) => ({ state: stateCode(state.properties.name) ?? null, path: round(outline(state)) }));
  return { lands, insets: far.map((inset) => ({ ...inset, state: inset.id === "npsa" ? "AS" : "VI" })), decades, layouts: parks.map((park, i): Layout => ({ map: map[i]!, size: size[i]!, age: age[i]!, state: stateOf(park) })) };
}

type Ring = number[][];
type Box = [[west: number, south: number], [east: number, north: number]];
const boxOf = (points: Ring): Box => {
  const [west, east] = d3.extent(points, (p) => p[0]) as [number, number];
  const [south, north] = d3.extent(points, (p) => p[1]) as [number, number];
  return [[west, south], [east, north]];
};
const ringArea = (ring: Ring) => Math.abs(d3.polygonArea(ring as [number, number][]));

type Point = [number, number];
const toLine = ([x, y]: Point, [ax, ay]: Point, [bx, by]: Point) => {
  const [dx, dy] = [bx - ax, by - ay];
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x - ax - t * dx, y - ay - t * dy);
};
/** The point inside a shape that is farthest from its edge, and how far that is. */
function heartOf(pieces: Point[][][], width: number, height: number): { x: number; y: number; room: number } {
  let best = { x: width / 2, y: height / 2, room: 0 };
  for (let x = 5; x < width; x += 10) for (let y = 5; y < height; y += 10) {
    for (const [outside, ...holes] of pieces) {
      if (!d3.polygonContains(outside!, [x, y]) || holes.some((hole) => d3.polygonContains(hole, [x, y]))) continue;
      let room = Infinity;
      for (const ring of [outside!, ...holes]) for (let i = 1; i < ring.length && room > best.room; i++) room = Math.min(room, toLine([x, y], ring[i - 1]!, ring[i]!));
      if (room > best.room) best = { x, y, room };
    }
  }
  return { x: best.x, y: best.y, room: tidy(best.room) };
}

/**
 * The park's shape, drawn to fit a frame. Some parks own a small patch many
 * miles away, such as Crater Lake's; it is left out, or the park would shrink.
 */
export function parkShape(outline: { coordinates: Ring[][] } | null, width: number, height: number) {
  if (!outline) return null;
  const pieces = outline.coordinates;
  const biggest = d3.max(pieces, (piece) => ringArea(piece[0]!))!;
  const box = boxOf(pieces.filter((piece) => ringArea(piece[0]!) > biggest / 200).flatMap((piece) => piece[0]!));
  const [[west, south], [east, north]] = box;
  const kept = pieces.filter((piece) => piece[0]!.some(([x, y]) => x! >= west && x! <= east && y! >= south && y! <= north));
  const squeeze = Math.cos(((south + north) / 2) * (Math.PI / 180));
  const scale = Math.min(width / ((east - west) * squeeze), height / (north - south));
  const left = (width - (east - west) * squeeze * scale) / 2;
  const top = (height - (north - south) * scale) / 2;
  const at = ([x, y]: number[]) => `${(left + (x! - west) * squeeze * scale).toFixed(1)},${(top + (north - y!) * scale).toFixed(1)}`;
  const drawn = kept.map((piece) => piece.map((ring) => ring.map(([x, y]) => [left + (x! - west) * squeeze * scale, top + (north - y!) * scale] as [number, number])));
  const area = d3.sum(kept, ([outside, ...holes]) => ringArea(outside!) - d3.sum(holes, ringArea));
  return {
    path: kept.flat().map((ring) => `M${ring.map(at).join("L")}Z`).join(""),
    box,
    /** Where the shape sits in its drawing, and its roomiest point. */
    frame: { x: tidy(left), y: tidy(top), w: tidy(width - 2 * left), h: tidy(height - 2 * top) },
    heart: heartOf(drawn, width, height),
    /** How much of the frame the park covers, from 0 to 1. */
    fill: (area * squeeze * scale * scale) / (width * height),
    trimmed: kept.length < pieces.length,
  };
}

/** How tall a page of the passport is for its width. */
export const PAGE = { width: 300, height: 200 };
/** Places for a number of stamps on one page: as if dropped there by hand, close together but each in sight. */
export function stampSlots(n: number): { x: number; y: number; w: number }[] {
  const r = Math.min(n < 3 ? 66 : 54, Math.sqrt((PAGE.width * PAGE.height * 0.84) / (n * Math.PI)));
  const spots = d3.range(n).map((i) => ({ x: Math.cos(i * 2.4) * 20 * Math.sqrt(i), y: Math.sin(i * 2.4) * 14 * Math.sqrt(i) }));
  const inside = (value: number, size: number) => Math.max(r + 2 - size / 2, Math.min(size / 2 - r - 2, value));
  const force = d3.forceSimulation(spots).force("apart", d3.forceCollide(r * 0.95).iterations(6)).force("x", d3.forceX(0).strength(0.02)).force("y", d3.forceY(0).strength(0.05)).stop();
  for (let i = 0; i < 300; i++) { force.tick(); for (const spot of spots) { spot.x = inside(spot.x, PAGE.width); spot.y = inside(spot.y, PAGE.height); } }
  // From the middle, and then each as far as it can be from those before it, so that a few stamps already fill the page.
  const order = [d3.least(spots, ({ x, y }) => Math.hypot(x, y))!];
  while (order.length < n) order.push(d3.greatest(spots.filter((spot) => !order.includes(spot)), (spot) => d3.min(order, (one) => Math.hypot(one.x - spot.x, one.y - spot.y))!)!);
  return order.map(({ x, y }) => ({ x: tidy((50 + (x / PAGE.width) * 100)), y: tidy(50 + (y / PAGE.height) * 100), w: tidy((200 * r) / PAGE.width) }));
}

/** The park's outline for the middle of its stamps, 100 by 80, without what is too small to print. */
export function stampShape(outline: { coordinates: Ring[][] } | null): string | null {
  const shape = parkShape(outline, 100, 80);
  if (!shape) return null;
  const rings = shape.path.split("M").filter(Boolean).map((ring) => {
    const kept: Point[] = [];
    for (const point of ring.replace("Z", "").split("L").map((entry) => entry.split(",").map(Number) as Point)) if (!kept.length || Math.hypot(point[0] - kept.at(-1)![0], point[1] - kept.at(-1)![1]) > 1.1) kept.push(point);
    return kept;
  });
  const biggest = d3.max(rings, ringArea)!;
  // A narrow park can have no ring that is large, so the biggest always stays.
  return rings.filter((ring) => ring.length > 2 && ringArea(ring) >= Math.min(1.5, biggest)).map((ring) => `M${ring.map((point) => point.join(",")).join("L")}Z`).join("");
}

import "server-only";
import type { ParkCard } from "@parks/core/site";
import * as d3 from "d3";
import type { Feature, FeatureCollection, Geometry } from "geojson";
import { feature } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";
import atlas from "us-atlas/states-10m.json";

/** The three ways the front page arranges the same 64 parks, worked out once at build time. */
export const FRAME = { width: 1000, height: 620 };
/** A square or oblong tile, by its top left corner. */
export type Spot = { x: number; y: number; w: number; h: number };
export type Layout = { map: Spot; size: Spot; age: Spot };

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
const tidy = (value: number) => Math.round(value * 10) / 10;

/** Pushes square tiles apart until none overlap, keeping each as near its own place as it can. */
function settle(places: { x: number; y: number }[], side: number, gap: number): Spot[] {
  const { width, height } = FRAME;
  const room = side + gap;
  const at = places.map(({ x, y }) => ({ x, y }));
  const apart = () => {
    for (let i = 0; i < at.length; i++) for (let j = i + 1; j < at.length; j++) {
      const [a, b] = [at[i]!, at[j]!];
      const [dx, dy] = [b.x - a.x, b.y - a.y];
      const [overX, overY] = [room - Math.abs(dx), room - Math.abs(dy)];
      if (overX <= 0 || overY <= 0) continue;
      // The shorter way out moves them least.
      if (overX < overY) { const push = (overX / 2) * (dx < 0 ? -1 : 1); a.x -= push; b.x += push; }
      else { const push = (overY / 2) * (dy < 0 ? -1 : 1); a.y -= push; b.y += push; }
    }
    for (const tile of at) {
      tile.x = Math.max(side / 2, Math.min(width - side / 2, tile.x));
      tile.y = Math.max(side / 2, Math.min(height - side / 2, tile.y));
    }
  };
  for (let i = 0; i < 300; i++) {
    at.forEach((tile, k) => { tile.x += (places[k]!.x - tile.x) * 0.06; tile.y += (places[k]!.y - tile.y) * 0.06; });
    apart();
  }
  for (let i = 0; i < 200; i++) apart();
  return at.map(({ x, y }) => ({ x: tidy(x - side / 2), y: tidy(y - side / 2), w: side, h: side }));
}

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
  const { land, insets: far, place } = landMap(FRAME.width, FRAME.height, 14);
  const map = settle(parks.map(place), SIDE, 2);
  const size = bySize(parks);
  const { spots: age, decades } = byAge(parks);
  return { land, insets: far, decades, layouts: parks.map((_, i): Layout => ({ map: map[i]!, size: size[i]!, age: age[i]! })) };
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

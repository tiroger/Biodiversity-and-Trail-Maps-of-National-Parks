import "server-only";
import type { ParkCard } from "@parks/core/site";
import * as d3 from "d3";
import type { Feature, FeatureCollection, Geometry } from "geojson";
import { feature } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";
import atlas from "us-atlas/states-10m.json";

/** The three ways the front page arranges the same 64 parks, worked out once at build time. */
export const FRAME = { width: 1000, height: 620 };
export type Spot = { x: number; y: number; r: number };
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

type Node = d3.SimulationNodeDatum & { tx: number; ty: number; r: number };
/** Pushes circles apart until none overlap, keeping each as near its own place as it can. */
function settle(nodes: Node[], pull: { x: number; y: number }, gap: number): Spot[] {
  const { width, height } = FRAME;
  const simulation = d3.forceSimulation(nodes).stop()
    .force("x", d3.forceX<Node>((node) => node.tx).strength(pull.x))
    .force("y", d3.forceY<Node>((node) => node.ty).strength(pull.y))
    .force("apart", d3.forceCollide<Node>((node) => node.r + gap).iterations(6));
  for (let i = 0; i < 400; i++) {
    simulation.tick();
    for (const node of nodes) {
      node.x = Math.max(node.r + 4, Math.min(width - node.r - 4, node.x!));
      node.y = Math.max(node.r + 4, Math.min(height - node.r - 4, node.y!));
    }
  }
  return nodes.map((node) => ({ x: Math.round(node.x!), y: Math.round(node.y!), r: Math.round(node.r * 10) / 10 }));
}

export const AGE_RANGE = [1868, 2024] as const;
export const yearScale = d3.scaleLinear([...AGE_RANGE], [30, FRAME.width - 30]);
const yearOf = (day: string) => Number(day.slice(0, 4)) + Number(day.slice(5, 7)) / 12;

export function parkLayouts(parks: ParkCard[]) {
  const { width, height } = FRAME;
  const { land, insets: far, place } = landMap(width, height, 14);
  const pins = parks.map(place);
  const node = (tx: number, ty: number, r: number): Node => ({ x: tx, y: ty, tx, ty, r });
  const map = settle(parks.map((_, i) => node(pins[i]!.x, pins[i]!.y, 18)), { x: 0.25, y: 0.25 }, 1);
  const total = d3.sum(parks, (park) => park.acres);
  const radius = (acres: number) => Math.max(5, Math.sqrt((acres / total) * width * height * 0.6 / Math.PI));
  const bySize = d3.sort(d3.range(parks.length), (i) => -parks[i]!.acres);
  const packed = settle(bySize.map((i, rank) => node(width / 2 + Math.cos(rank * 2.4) * rank * 6, height / 2 + Math.sin(rank * 2.4) * rank * 3, radius(parks[i]!.acres)))
    .map((entry) => ({ ...entry, tx: width / 2, ty: height / 2 })), { x: 0.03, y: 0.07 }, 2);
  const size = new Map(bySize.map((i, rank) => [i, packed[rank]!]));
  const age = settle(parks.map((park) => node(yearScale(yearOf(park.established_on)), height / 2, 22)), { x: 0.9, y: 0.05 }, 1.5);
  return { land, insets: far, layouts: parks.map((_, i): Layout => ({ map: map[i]!, size: size.get(i)!, age: age[i]! })) };
}

type Ring = number[][];
type Box = [[west: number, south: number], [east: number, north: number]];
const boxOf = (points: Ring): Box => {
  const [west, east] = d3.extent(points, (p) => p[0]) as [number, number];
  const [south, north] = d3.extent(points, (p) => p[1]) as [number, number];
  return [[west, south], [east, north]];
};
const ringArea = (ring: Ring) => Math.abs(d3.polygonArea(ring as [number, number][]));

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
  const area = d3.sum(kept, ([outside, ...holes]) => ringArea(outside!) - d3.sum(holes, ringArea));
  return {
    path: kept.flat().map((ring) => `M${ring.map(at).join("L")}Z`).join(""),
    box,
    /** How much of the frame the park covers, from 0 to 1. */
    fill: (area * squeeze * scale * scale) / (width * height),
    trimmed: kept.length < pieces.length,
  };
}

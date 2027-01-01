import type { Campsite } from "@parks/core/camp";
import type mapboxgl from "mapbox-gl";

import { calm } from "./grow";

const TOKEN = process.env.NEXT_PUBLIC_MAPBOX_TOKEN;
export const hasMap = Boolean(TOKEN);
export type Fire = { id: string; name: string; /** Under the name. */ note?: string; at: [number, number]; size: number; out: boolean; /** Keeps its name to itself until it is pointed at. */ hush?: boolean };
type Calls = { onPark: (id: string) => void; onCamp: (id: string) => void; onSite: (id: string | null) => void };
type Lamp = { id: string; /** Days ahead at which it lights up. Undefined where the site could not be booked. */ at: number | null | undefined; now: number; fits: boolean; on: boolean; best: boolean };

/** Tents and campers, as drawn on a card: dark, and with a light inside. */
function draw(kind: "tent" | "rv" | "cabin", lit: boolean): ImageData {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 96;
  const g = canvas.getContext("2d")!;
  const shape = (color: string, ...points: [number, number][]) => { g.beginPath(); points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fillStyle = color; g.fill(); };
  const [side, face, door, edge] = lit ? ["#f07a1f", "#ffae52", "#fff3cf", "#7a2e05"] : ["#54677f", "#8295ad", "#3a4b61", "#0d1826"];
  g.strokeStyle = edge;
  g.lineWidth = 7;
  g.lineJoin = "round";
  const around = (...points: [number, number][]) => { g.beginPath(); points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.stroke(); };
  if (kind === "tent") {
    around([36, 16], [64, 16], [92, 80], [4, 80]);
    shape(side, [36, 16], [64, 16], [92, 80], [64, 80]);
    shape(face, [36, 16], [68, 80], [4, 80]);
    shape(door, [36, 40], [49, 80], [23, 80]);
  } else if (kind === "rv") {
    around([6, 26], [70, 26], [78, 46], [92, 52], [92, 74], [6, 74]);
    shape(face, [6, 26], [70, 26], [78, 46], [92, 52], [92, 74], [6, 74]);
    shape(side, [6, 60], [92, 60], [92, 74], [6, 74]);
    shape(door, [16, 36], [42, 36], [42, 52], [16, 52]);
    shape(door, [52, 36], [66, 36], [71, 52], [52, 52]);
    for (const x of [24, 74]) { g.beginPath(); g.arc(x, 75, 9, 0, 7); g.fillStyle = edge; g.fill(); }
  } else {
    around([48, 14], [92, 44], [82, 48], [82, 80], [14, 80], [14, 48], [4, 44]);
    shape(face, [14, 40], [82, 40], [82, 80], [14, 80]);
    shape(side, [48, 14], [92, 44], [82, 50], [14, 50], [4, 44]);
    shape(door, [38, 56], [58, 56], [58, 80], [38, 80]);
  }
  return g.getImageData(0, 0, 96, 96);
}
const KINDS = { any: "tent", tent: "tent", walk_in: "tent", group: "tent", horse: "tent", rv: "rv", cabin: "cabin" } as const;
/** North America from space, with Alaska and Hawaii in sight. */
const COUNTRY = { center: [-113, 43] as [number, number], pitch: 0, bearing: 0 };

/** The night map. It flies from the whole country to a park and down to single tents. */
export class CampMap {
  private map: mapboxgl.Map | null = null;
  private mapbox: typeof mapboxgl | null = null;
  private fires = new Map<string, { marker: mapboxgl.Marker; pin: HTMLButtonElement; kind: "park" | "camp" }>();
  private lamps: Lamp[] = [];
  private index = new Map<string, number>();
  private frame = 0;
  private last = 0;
  private days = Infinity;
  private gone = false;
  /** What was asked for before the map was there. */
  private wish: (() => void) | null = null;
  readonly ready: Promise<boolean>;

  constructor(private holder: HTMLElement, private calls: Calls) { this.ready = this.start(); }

  private async start(): Promise<boolean> {
    if (!TOKEN) return false;
    const { default: mapbox } = await import("mapbox-gl");
    if (this.gone || !mapbox.supported()) return false;
    this.mapbox = mapbox;
    const map = new mapbox.Map({
      container: this.holder, accessToken: TOKEN, style: "mapbox://styles/mapbox/standard", projection: "globe", ...COUNTRY, zoom: this.away(), maxPitch: 70, attributionControl: false,
      config: { basemap: { lightPreset: "night", show3dObjects: false, showPointOfInterestLabels: false, showTransitLabels: false, showPlaceLabels: false, showRoadLabels: false, showPedestrianRoads: true } },
    });
    this.map = map;
    map.addControl(new mapbox.AttributionControl({ compact: true }), "bottom-right");
    map.getCanvas().setAttribute("aria-hidden", "true");
    map.getCanvas().tabIndex = -1;
    map.on("style.load", () => this.pitch());
    map.on("click", (event) => this.calls.onSite(this.siteAt(event.point)));
    map.on("mousemove", (event) => { map.getCanvas().style.cursor = this.siteAt(event.point) ? "pointer" : ""; });
    map.on("moveend", () => this.makeRoom());
    this.wish?.();
    await new Promise<void>((done) => { map.once("load", () => done()); setTimeout(done, 4000); });
    if (!this.gone) this.holder.dataset.ready = "";
    return true;
  }

  /** So far away that the country fills the place the map has. */
  private away() { return Math.max(1.4, Math.min(3.2, Math.log2(this.holder.clientWidth / 190))); }

  private pitch() {
    const map = this.map!;
    for (const kind of ["tent", "rv", "cabin"] as const) for (const lit of [false, true]) map.addImage(`${kind}-${lit ? "lit" : "dark"}`, draw(kind, lit), { pixelRatio: 3 });
    map.addSource("sites", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
    const state = (name: string, other: number): mapboxgl.ExpressionSpecification => ["coalesce", ["feature-state", name], other];
    const grows = (...sizes: [number, number, number, number]): mapboxgl.ExpressionSpecification => ["interpolate", ["exponential", 1.6], ["zoom"], 14, sizes[0], 16, sizes[1], 18, sizes[2], 20, sizes[3]];
    map.addLayer({ id: "glow", type: "circle", source: "sites", slot: "top", paint: { "circle-radius": grows(5, 15, 42, 90), "circle-blur": 1, "circle-color": "#ff8a2b", "circle-opacity": ["*", 0.42, state("lit", 0), state("fits", 1)], "circle-emissive-strength": 1 } });
    map.addLayer({ id: "ring", type: "circle", source: "sites", slot: "top", paint: { "circle-radius": grows(4, 11, 26, 44), "circle-color": "#ffffff", "circle-opacity": ["*", 0.28, state("best", 0)], "circle-stroke-color": "#ffffff", "circle-stroke-width": 2.5, "circle-stroke-opacity": ["max", state("best", 0), state("on", 0)], "circle-emissive-strength": 1 } });
    for (const lit of [false, true]) {
      map.addLayer({
        id: lit ? "lit" : "dark", type: "symbol", source: "sites", slot: "top",
        layout: { "icon-image": ["concat", ["get", "kind"], lit ? "-lit" : "-dark"], "icon-size": grows(0.24, 0.5, 1, 1.5), "icon-allow-overlap": true, "icon-ignore-placement": true, "icon-anchor": "center", "symbol-z-order": "viewport-y" },
        paint: { "icon-opacity": ["*", lit ? state("lit", 0) : ["-", 1, state("lit", 0)], state("fits", 1)], "icon-emissive-strength": 1 },
      });
    }
    this.styled = true;
    this.waiting?.();
  }
  private styled = false;
  private waiting: (() => void) | null = null;

  private go(act: (map: mapboxgl.Map) => void) {
    this.wish = () => act(this.map!);
    if (this.map) this.wish();
  }

  /** The fires for the whole country, one for each park, or for the campgrounds of one park. */
  setFires(kind: "park" | "camp", fires: Fire[], chosen: string | null) {
    const show = () => {
      const keep = new Set(fires.map(({ id }) => `${kind} ${id}`));
      for (const [key, { marker, pin, kind: was }] of this.fires) if (was === kind && !keep.has(key)) { this.fires.delete(key); pin.dataset.gone = ""; setTimeout(() => marker.remove(), calm() ? 0 : 400); }
      for (const { id, name, note, at, size, out, hush } of fires) {
        const key = `${kind} ${id}`;
        let fire = this.fires.get(key);
        if (!fire) {
          const pin = document.createElement("button");
          pin.type = "button";
          pin.className = `campfire of-${kind}`;
          pin.innerHTML = '<span class="blaze" aria-hidden="true"><svg viewBox="0 0 40 48"><path class="flame" d="M20 1C23 11 35 17 35 31A15 15 0 0 1 5 31C5 23 10 21 12 13 16 16 18 11 20 1Z"/><path class="heart" d="M20 20C22 26 28 28 28 36A8 8 0 0 1 12 36C12 31 17 29 20 20Z"/></svg></span><span class="fire-name"></span>';
          pin.style.setProperty("--late", `${-Math.round(Math.random() * 1800)}ms`);
          pin.addEventListener("click", (event) => { event.stopPropagation(); (kind === "park" ? this.calls.onPark : this.calls.onCamp)(id); });
          fire = { pin, kind, marker: new this.mapbox!.Marker({ element: pin, anchor: "bottom", occludedOpacity: 0 }).setLngLat(at).addTo(this.map!) };
          this.fires.set(key, fire);
        }
        const { pin } = fire;
        pin.style.setProperty("--size", size.toFixed(2));
        pin.toggleAttribute("data-out", out);
        pin.toggleAttribute("data-hush", hush === true);
        pin.toggleAttribute("data-chosen", chosen === id);
        pin.lastElementChild!.innerHTML = "";
        pin.lastElementChild!.append(name, ...(note ? [Object.assign(document.createElement("small"), { textContent: note })] : []));
      }
      if (!this.map!.isMoving()) this.makeRoom();
    };
    // While the map was still starting, a newer call may have come.
    this.newest[kind] = show;
    if (this.map) show(); else void this.ready.then((there) => { if (there && !this.gone && this.newest[kind] === show) show(); });
  }
  private newest: { park?: () => void; camp?: () => void } = {};
  /** A name goes under its fire, or over it, or waits until it is pointed at, so that none lies on another name or fire. The biggest campgrounds choose first. */
  private makeRoom() {
    type Box = { left: number; right: number; top: number; bottom: number };
    const taken: Box[] = [];
    const pins = [...this.fires.values()].filter(({ kind, pin }) => kind === "camp" && !("gone" in pin.dataset)).map(({ pin }) => ({ pin, size: Number(pin.style.getPropertyValue("--size")), fire: pin.getBoundingClientRect(), name: pin.lastElementChild as HTMLElement }));
    const edge = this.holder.getBoundingClientRect();
    for (const { pin, fire, name } of pins.toSorted((a, b) => b.size - a.size)) {
      if ("hush" in pin.dataset) { pin.dataset.quiet = ""; continue; }
      const [half, tall, middle] = [name.offsetWidth / 2, name.offsetHeight, (fire.left + fire.right) / 2];
      const spot = (top: number): Box => ({ left: middle - half, right: middle + half, top, bottom: top + tall });
      const free = (box: Box) => box.left > edge.left && box.right < edge.right && ![...taken, ...pins.flatMap((other) => (other.pin === pin || "hush" in other.pin.dataset ? [] : [other.fire]))].some((other) => box.left < other.right + 3 && box.right + 3 > other.left && box.top < other.bottom + 2 && box.bottom + 2 > other.top);
      const [under, over] = [spot(fire.bottom + 5), spot(fire.top - tall - 5)];
      const box = free(under) ? under : free(over) ? over : null;
      pin.toggleAttribute("data-over", box === over);
      pin.toggleAttribute("data-quiet", !box);
      if (box) taken.push(box);
    }
  }
  /** Lights up a fire while its row is pointed at. */
  point(id: string | null) { for (const [key, { pin }] of this.fires) pin.toggleAttribute("data-near", id !== null && key.endsWith(` ${id}`)); }

  toCountry() { this.go((map) => this.fly(map, { ...COUNTRY, zoom: this.away() }, 2600)); }
  toPark(places: [number, number][]) {
    this.go((map) => {
      const camera = map.cameraForBounds(around(places), { padding: this.room(0.17), maxZoom: 11.5 });
      if (camera) this.fly(map, { center: camera.center, zoom: camera.zoom, pitch: 35, bearing: 0 }, 3000);
    });
  }
  toCamp(places: [number, number][]) {
    this.go((map) => {
      const [[west, south], [east, north]] = around(places);
      const { clientWidth, clientHeight } = this.holder;
      // Seen from the side, what lies from south to north takes less room than from above.
      const wide = (clientWidth * 0.78 * 360) / (512 * (east - west));
      const tall = (clientHeight * 0.66 * 360 * Math.cos((north * Math.PI) / 180)) / (512 * (north - south) * 0.78);
      this.fly(map, { center: [(west + east) / 2, (south + north) / 2], zoom: Math.min(17.4, Math.log2(Math.min(wide, tall))), pitch: 50, bearing: 0 }, 3600);
    });
  }
  /** Brings one tent nearer, without leaving the others. */
  toSite(at: [number, number]) { this.go((map) => this.fly(map, { center: at, zoom: Math.max(map.getZoom(), 17.2), pitch: 55 }, 1200)); }
  private room(part: number) { const side = this.holder.clientWidth * part; return { left: side, right: side, top: Math.min(110, this.holder.clientHeight * 0.18), bottom: Math.min(70, this.holder.clientHeight * 0.14) }; }
  private fly(map: mapboxgl.Map, to: mapboxgl.EasingOptions, duration: number) { if (calm()) map.jumpTo(to); else map.flyTo({ ...to, duration, curve: 1.35, essential: true }); }

  /** Pitches the tents of one campground, all dark. */
  setSites(sites: Campsite[]) {
    const show = () => {
      const map = this.map!;
      cancelAnimationFrame(this.frame);
      map.removeFeatureState({ source: "sites" });
      const placed = sites.filter(({ at }) => at);
      this.lamps = placed.map(({ id }) => ({ id, at: undefined, now: 0, fits: true, on: false, best: false }));
      this.index = new Map(placed.map(({ id }, i) => [id, i]));
      (map.getSource("sites") as mapboxgl.GeoJSONSource).setData({ type: "FeatureCollection", features: placed.map(({ at, kind }, id) => ({ type: "Feature", id, properties: { kind: KINDS[kind] }, geometry: { type: "Point", coordinates: at! } })) });
    };
    if (this.styled) show(); else this.waiting = show;
  }
  private whenStyled(act: () => void) {
    if (this.styled) return act();
    const before = this.waiting;
    this.waiting = () => { before?.(); act(); };
  }
  /** When each tent's light goes on. */
  setLights(lights: Map<string, number | null>) { this.whenStyled(() => { for (const lamp of this.lamps) lamp.at = lights.get(lamp.id); this.burn(); }); }
  /** Shows the campground this many days ahead. */
  setDays(days: number) { this.days = days; this.whenStyled(() => this.burn()); }
  /** Dims the tents that do not suit. */
  setFits(suits: (id: string) => boolean) { this.whenStyled(() => { this.lamps.forEach((lamp, id) => { const now = suits(lamp.id); if (lamp.fits !== now) { lamp.fits = now; this.map!.setFeatureState({ source: "sites", id }, { fits: now ? 1 : 0.12 }); } }); }); }
  mark(best: ReadonlySet<string>, on: string | null) {
    this.whenStyled(() => this.lamps.forEach((lamp, id) => {
      const [isBest, isOn] = [best.has(lamp.id), lamp.id === on];
      if (lamp.best !== isBest || lamp.on !== isOn) { Object.assign(lamp, { best: isBest, on: isOn }); this.map!.setFeatureState({ source: "sites", id }, { best: isBest ? 1 : 0, on: isOn ? 1 : 0 }); }
    }));
  }

  /** Each light fades in or out by itself, and only those that change are touched. */
  private burn() {
    cancelAnimationFrame(this.frame);
    this.last = performance.now();
    const step = (time: number) => {
      const part = calm() ? 1 : Math.min(1, Math.max(0, time - this.last) / 260);
      this.last = time;
      let moving = false;
      this.lamps.forEach((lamp, id) => {
        const goal = typeof lamp.at === "number" && lamp.at >= this.days ? 1 : 0;
        if (lamp.now === goal) return;
        lamp.now = goal > lamp.now ? Math.min(1, lamp.now + part) : Math.max(0, lamp.now - part);
        if (lamp.now !== goal) moving = true;
        this.map!.setFeatureState({ source: "sites", id }, { lit: lamp.now });
      });
      if (moving) this.frame = requestAnimationFrame(step);
    };
    this.frame = requestAnimationFrame(step);
  }

  /** The tent under the finger, or the nearest one a fingertip away. */
  private siteAt({ x, y }: { x: number; y: number }): string | null {
    if (!this.styled || !this.lamps.length) return null;
    const near = this.map!.queryRenderedFeatures([[x - 12, y - 12], [x + 12, y + 12]], { layers: ["dark", "lit"] });
    let best: { id: string; far: number } | null = null;
    for (const { id, geometry } of near) {
      if (geometry.type !== "Point") continue;
      const at = this.map!.project(geometry.coordinates as [number, number]);
      const far = Math.hypot(at.x - x, at.y - y);
      if (!best || far < best.far) best = { id: this.lamps[id as number]!.id, far };
    }
    return best?.id ?? null;
  }
  /** Whether a campground has single tents on the map. */
  has(id: string) { return this.index.has(id); }

  destroy() {
    this.gone = true;
    cancelAnimationFrame(this.frame);
    this.map?.remove();
    this.map = null;
    this.styled = false;
  }
}

function around(places: [number, number][]): [[number, number], [number, number]] {
  const [x, y] = [places.map(([longitude]) => longitude), places.map(([, latitude]) => latitude)];
  return [[Math.min(...x) - 1e-4, Math.min(...y) - 1e-4], [Math.max(...x) + 1e-4, Math.max(...y) + 1e-4]];
}

"use client";

import "mapbox-gl/dist/mapbox-gl.css";

import type { Outline } from "@parks/core/site";
import type { Map as MapboxMap } from "mapbox-gl";
import { useEffect, useRef, useState } from "react";

import { calm } from "@/lib/grow";

type Camp = { id: string; name: string; longitude: number; latitude: number };
type Props = { name: string; outline: Outline | null; box: [[number, number], [number, number]] | null; camps: Camp[]; centre: [number, number] };

const TOKEN = process.env.NEXT_PUBLIC_MAPBOX_TOKEN;
const STYLES = { trails: "mapbox://styles/mapbox/outdoors-v12", satellite: "mapbox://styles/mapbox/satellite-streets-v12" };
type Style = keyof typeof STYLES;
const TILT = 50;

/** The park in 3D, with its outline and campgrounds. Without a map the campground list still has everything. */
export function ParkMap({ name, outline, box, camps, centre }: Props) {
  const holder = useRef<HTMLDivElement>(null);
  const map = useRef<MapboxMap | null>(null);
  const [style, setStyle] = useState<Style>("trails");
  const [flat, setFlat] = useState(false);
  const [failed, setFailed] = useState(!TOKEN);

  useEffect(() => {
    if (!TOKEN) return;
    let gone = false;

    async function draw() {
      const { default: mapbox } = await import("mapbox-gl");
      if (gone) return;
      if (!mapbox.supported()) return setFailed(true);
      const made = new mapbox.Map({
        container: holder.current!, accessToken: TOKEN, style: STYLES.trails, projection: "mercator",
        ...(box ? { bounds: box, fitBoundsOptions: { padding: 40, pitch: TILT } } : { center: centre, zoom: 9, pitch: TILT }),
        maxPitch: 75, cooperativeGestures: true,
      });
      map.current = made;
      const ready = () => { if (!gone) holder.current!.dataset.ready = ""; };
      made.once("load", ready);
      setTimeout(ready, 3000); // On a slow line it is better to see the map fill in.
      made.addControl(new mapbox.NavigationControl({ visualizePitch: true }), "bottom-right");
      made.addControl(new mapbox.FullscreenControl(), "bottom-right");
      // Runs again after each change of style, which clears whatever was added.
      made.on("style.load", () => {
        made.addSource("heights", { type: "raster-dem", url: "mapbox://mapbox.mapbox-terrain-dem-v1", tileSize: 512, maxzoom: 14 });
        made.setTerrain({ source: "heights", exaggeration: 1.4 });
        if (!outline) return;
        made.addSource("park", { type: "geojson", data: { type: "Feature", properties: {}, geometry: outline } });
        made.addLayer({ id: "park-edge", type: "line", source: "park", layout: { "line-join": "round" }, paint: { "line-color": "#10202a", "line-width": 7 } });
        made.addLayer({ id: "park-line", type: "line", source: "park", layout: { "line-join": "round" }, paint: { "line-color": "#ffd34e", "line-width": 3 } });
      });
      for (const camp of camps) {
        const pin = document.createElement("button");
        pin.type = "button";
        pin.className = "camp-pin";
        pin.setAttribute("aria-label", camp.name);
        new mapbox.Marker({ element: pin, anchor: "bottom" }).setLngLat([camp.longitude, camp.latitude])
          .setPopup(new mapbox.Popup({ offset: 32, closeButton: false }).setText(camp.name)).addTo(made);
      }
    }

    // Reading the map's code takes a moment, so that is done while nobody is scrolling yet.
    const early = setTimeout(() => (window.requestIdleCallback ?? setTimeout)(() => { if (!gone) import("mapbox-gl").catch(() => {}); }), 1500);
    // Mapbox counts each map that opens, so this one waits until it is nearly on screen.
    // Starting it holds up the page for a moment, so it also waits for a pause in the scrolling.
    let pause: ReturnType<typeof setTimeout> | undefined;
    const soon = () => { clearTimeout(pause); pause = setTimeout(() => { stop(); draw().catch(() => setFailed(true)); }, 140); };
    const watcher = new IntersectionObserver(([entry]) => {
      clearTimeout(pause);
      removeEventListener("scroll", soon);
      if (!entry!.isIntersecting) return;
      addEventListener("scroll", soon, { passive: true });
      soon();
    }, { rootMargin: "300px" });
    const stop = () => { clearTimeout(pause); removeEventListener("scroll", soon); watcher.disconnect(); };
    watcher.observe(holder.current!);
    return () => { gone = true; clearTimeout(early); stop(); map.current?.remove(); map.current = null; };
  }, [outline, box, camps, centre]);

  function choose(next: Style) {
    const made = map.current;
    if (!made || next === style) return;
    setStyle(next);
    if (calm()) return void made.setStyle(STYLES[next]);
    // A new style starts empty, so a picture of the old one stays on top until it is drawn.
    made.once("render", () => {
      const [from, to] = [made.getCanvas(), document.createElement("canvas")];
      to.className = "last-map";
      [to.width, to.height] = [from.width, from.height];
      to.getContext("2d")!.drawImage(from, 0, 0);
      from.after(to); // Under the campground pins.
      const clear = () => { clearTimeout(late); made.off("idle", clear); made.off("movestart", clear); const gone = () => to.remove(); to.animate({ opacity: [1, 0] }, { duration: 500, easing: "ease-out", fill: "both" }).finished.then(gone, gone); };
      const late = setTimeout(clear, 4000);
      setTimeout(() => { made.setStyle(STYLES[next]); made.on("idle", clear); made.on("movestart", clear); });
    });
    made.triggerRepaint();
  }
  function tilt() {
    setFlat(!flat);
    map.current?.easeTo({ pitch: flat ? TILT : 0, bearing: 0 });
  }
  if (failed) return null;
  return (
    <div className="map-frame">
      <div className="map-choices" role="group" aria-label="Map style">
        <button type="button" className="quiet" aria-pressed={style === "trails"} onClick={() => choose("trails")}>Trails</button>
        <button type="button" className="quiet" aria-pressed={style === "satellite"} onClick={() => choose("satellite")}>Satellite</button>
        <button type="button" className="quiet" aria-pressed={!flat} onClick={tilt}>3D</button>
      </div>
      <div ref={holder} className="park-map" role="region" aria-label={`Map of ${name}${camps.length ? " with its campgrounds" : ""}`} />
    </div>
  );
}

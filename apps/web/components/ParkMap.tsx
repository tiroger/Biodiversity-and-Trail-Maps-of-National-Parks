"use client";

import "maplibre-gl/dist/maplibre-gl.css";

import type { Outline } from "@parks/core/site";
import { LngLatBounds, MapLibreMap, Marker, NavigationControl, Popup, setWorkerUrl } from "maplibre-gl";
import { useEffect, useRef, useState } from "react";

type Camp = { id: string; name: string; longitude: number; latitude: number };

/** The park's outline and campgrounds on the US Geological Survey's topographic map, which is free to use. */
export function ParkMap({ name, outline, box, camps, centre }: { name: string; outline: Outline | null; box: [[number, number], [number, number]] | null; camps: Camp[]; centre: [number, number] }) {
  const holder = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setWorkerUrl("/maplibre-gl-worker.mjs");
    const bounds = box && new LngLatBounds(...box);
    let map: MapLibreMap;
    try {
      map = new MapLibreMap({
        container: holder.current!,
        style: {
          version: 8,
          sources: { topo: { type: "raster", tileSize: 256, maxzoom: 16, tiles: ["https://basemap.nationalmap.gov/arcgis/rest/services/USGSTopo/MapServer/tile/{z}/{y}/{x}"], attribution: "Map: U.S. Geological Survey" } },
          layers: [{ id: "topo", type: "raster", source: "topo" }],
        },
        ...(bounds ? { bounds, fitBoundsOptions: { padding: 36 } } : { center: centre, zoom: 9 }),
        maxZoom: 16, cooperativeGestures: true,
      });
    } catch {
      queueMicrotask(() => setFailed(true)); // No WebGL. The campground list still has everything.
      return;
    }
    map.addControl(new NavigationControl({ showCompass: false }), "top-right");
    map.on("load", () => {
      if (!outline) return;
      map.addSource("park", { type: "geojson", data: { type: "Feature", properties: {}, geometry: outline } });
      map.addLayer({ id: "park-fill", type: "fill", source: "park", paint: { "fill-color": "#0f3536", "fill-opacity": 0.12 } });
      map.addLayer({ id: "park-line", type: "line", source: "park", paint: { "line-color": "#0f3536", "line-width": 3 } });
    });
    for (const camp of camps) {
      const pin = document.createElement("button");
      pin.type = "button";
      pin.className = "camp-pin";
      pin.setAttribute("aria-label", camp.name);
      new Marker({ element: pin, anchor: "bottom" }).setLngLat([camp.longitude, camp.latitude]).setPopup(new Popup({ offset: 28, closeButton: false }).setText(camp.name)).addTo(map);
    }
    return () => map.remove();
  }, [outline, box, camps, centre]);

  return failed ? null : <div ref={holder} className="park-map" role="region" aria-label={`Map of ${name}${camps.length ? " with its campgrounds" : ""}`} />;
}

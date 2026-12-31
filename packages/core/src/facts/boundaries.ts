/** Official park outlines from the NPS Land Resources Division. They are public. */
const SERVICE = "https://services1.arcgis.com/fBc8EJBxQRMcHlei/arcgis/rest/services/NPS_Land_Resources_Division_Boundary_and_Tract_Data_Service/FeatureServer/2/query";
const METRES_PER_ACRE = 4046.86;

export type Outline = { type: "MultiPolygon"; coordinates: number[][][][] };
export type BoundarySnapshot = { fetched_on: string; outlines: Record<string, Outline> };

/** Detail that suits a park's own size: Gateway Arch and Wrangell-St. Elias are 90,000 times apart. */
export const outlineDetail = (acres: number): number => Math.sqrt(acres * METRES_PER_ACRE) / 500 / 111_000;

/** A park and its preserve are separate records, so their shapes are joined. */
export function joinOutlines(features: { geometry: { type: string; coordinates: any } | null }[]): Outline {
  const coordinates = features.flatMap(({ geometry }) =>
    geometry?.type === "Polygon" ? [geometry.coordinates] : geometry?.type === "MultiPolygon" ? geometry.coordinates : []);
  return { type: "MultiPolygon", coordinates };
}

export async function fetchBoundaries(parks: { park_id: string; acres: number }[]): Promise<BoundarySnapshot> {
  const outlines: Record<string, Outline> = {};
  const queue = [...parks];
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let park = queue.shift(); park; park = queue.shift()) {
      const query = new URLSearchParams({
        where: `UNIT_CODE = '${park.park_id.toUpperCase()}'`, outFields: "UNIT_CODE", returnGeometry: "true", outSR: "4326",
        maxAllowableOffset: outlineDetail(park.acres).toFixed(7), geometryPrecision: "5", f: "geojson",
      });
      const response = await fetch(`${SERVICE}?${query}`, { signal: AbortSignal.timeout(60_000) });
      if (!response.ok) throw new Error(`Outline of ${park.park_id}: ${response.status}`);
      const outline = joinOutlines(((await response.json()) as { features?: any[] }).features ?? []);
      if (!outline.coordinates.length) throw new Error(`No outline for ${park.park_id}`);
      outlines[park.park_id] = outline;
    }
  }));
  return { fetched_on: new Date().toISOString().slice(0, 10), outlines };
}

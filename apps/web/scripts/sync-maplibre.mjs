// MapLibre's worker is a module that imports a file beside it, and Turbopack
// does not find it inside the package. Serving both from /public fixes that.
import { copyFileSync, mkdirSync } from "node:fs";

const dist = new URL("./", import.meta.resolve("maplibre-gl"));
const target = new URL("../public/", import.meta.url);
mkdirSync(target, { recursive: true });
for (const file of ["maplibre-gl-worker.mjs", "maplibre-gl-shared.mjs"]) copyFileSync(new URL(file, dist), new URL(file, target));

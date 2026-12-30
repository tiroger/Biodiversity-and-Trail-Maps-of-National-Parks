import next from "eslint-config-next/core-web-vitals";
import typescript from "eslint-config-next/typescript";
import { defineConfig, globalIgnores } from "eslint/config";

export default defineConfig([
  ...next,
  ...typescript,
  // NPS and Wikimedia resize their own photos, so Next's image service would only add cost.
  { rules: { "@next/next/no-img-element": "off" } },
  globalIgnores([".next/**", "next-env.d.ts", "public/maplibre-gl-*.mjs"]),
]);

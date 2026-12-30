import { existsSync } from "node:fs";
import path from "node:path";
import { loadEnvFile } from "node:process";
import type { NextConfig } from "next";

// One .env file serves the whole repository. On a server the settings come from the host instead.
const file = path.join(import.meta.dirname, "../../.env");
if (existsSync(file)) loadEnvFile(file);

const config: NextConfig = {
  // A Mapbox public token is meant to be seen by browsers. Limit it to the site's address in the Mapbox account.
  env: { NEXT_PUBLIC_MAPBOX_TOKEN: process.env.MAPBOX_TOKEN ?? "" },
  transpilePackages: ["@parks/core"],
  turbopack: { root: path.join(import.meta.dirname, "../..") },
  poweredByHeader: false,
};
export default config;

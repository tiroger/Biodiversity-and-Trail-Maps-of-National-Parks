import { existsSync } from "node:fs";
import path from "node:path";
import { loadEnvFile } from "node:process";
import type { NextConfig } from "next";

// One .env file serves the whole repository. On a server the settings come from the host instead.
const file = path.join(import.meta.dirname, "../../.env");
if (existsSync(file)) loadEnvFile(file);

/** AWS gets the pages as plain files. */
const files = process.env.SITE_AS_FILES === "yes";

const config: NextConfig = {
  // Next.js does its work in .next when it makes files, so a site running at home is kept somewhere else.
  ...(files ? { output: "export", distDir: ".aws/site" } : { distDir: process.env.SITE_FOLDER || ".next" }),
  // Code that needs a server is in `.server.ts` files. On AWS, Lambda functions do its work.
  pageExtensions: files ? ["tsx", "ts"] : ["server.ts", "tsx", "ts"],
  // A Mapbox public token is meant to be seen by browsers. The live site has its own, limited to its address in the Mapbox account.
  env: { NEXT_PUBLIC_MAPBOX_TOKEN: (files ? process.env.MAPBOX_TOKEN_LIVE : process.env.MAPBOX_TOKEN) ?? "" },
  transpilePackages: ["@parks/core"],
  turbopack: { root: path.join(import.meta.dirname, "../..") },
  poweredByHeader: false,
};
export default config;

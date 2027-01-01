import { execFileSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";

/**
 * Downloads today's park facts, builds every page and puts them online. AWS
 * CodeBuild runs this every night, and after `npm run deploy`. When NPS cannot
 * be reached the pages are still built, from the last good download, and the
 * run ends as failed so that someone gets an email.
 */
const { PAGES_BUCKET, WORK_BUCKET, DISTRIBUTION_ID } = process.env;
if (!PAGES_BUCKET || !WORK_BUCKET || !DISTRIBUTION_ID) throw new Error("This runs in AWS CodeBuild. Use npm run deploy.");
const root = path.join(import.meta.dirname, "../../..");
const site = path.join(root, "apps/web/.aws/site");
const run = (command: string, ...args: string[]) => { execFileSync(command, args, { cwd: root, stdio: "inherit" }); };
const upload = (from: string, to: string, ...options: string[]) => run("aws", "s3", "sync", from, `s3://${PAGES_BUCKET}/${to}`, "--only-show-errors", ...options);
const problems: string[] = [];

run("aws", "s3", "cp", `s3://${WORK_BUCKET}/data/`, "data/build/", "--recursive", "--only-show-errors");
for (const [name, file] of [["nps", "nps.json"], ["boundaries", "boundaries.json"], ["species", "species.json"], ["campsites", "campsites.json"]] as const) {
  const attempt = (...command: [string, ...string[]]) => { try { run(...command); } catch { if (!problems.includes(`sync:${name}`)) problems.push(`sync:${name}`); } };
  attempt("npm", "run", `sync:${name}`);
  // Each file is only replaced by a good one, so it can be kept also after a problem. That matters for
  // the campsites, which are saved before the yearly bookings are counted.
  if (existsSync(path.join(root, "data/build", file))) attempt("aws", "s3", "cp", `data/build/${file}`, `s3://${WORK_BUCKET}/data/${file}`, "--only-show-errors");
  // For the campsites there is also a copy in the repository.
  else if (name !== "campsites") throw new Error(`There is no ${file} to build from.`);
}
run("npm", "run", "build:facts");
// The camp helper reads the same facts as the pages.
run("aws", "s3", "cp", "data/build/helper-facts.sqlite", `s3://${WORK_BUCKET}/data/helper-facts.sqlite`, "--only-show-errors");
try {
  // Only new photos are read. Without their colours those pages use the site's usual one, so this never stops the night's run.
  run("npm", "run", "sync:colors");
  run("aws", "s3", "cp", "data/build/colors.json", `s3://${WORK_BUCKET}/data/colors.json`, "--only-show-errors");
} catch { console.error("Keeping the colours from last time."); }
run("npm", "run", "build:files", "-w", "web");
const parks = readdirSync(path.join(site, "parks")).filter((file) => file.endsWith(".html")).length;
if (parks < 64) throw new Error(`Only ${parks} park pages were built, so nothing was put online.`);

// Scripts and styles first, because new pages need them. Old ones stay for people who still have an old page open.
upload(path.join(site, "_next/static"), "_next/static", "--cache-control", "public, max-age=31536000, immutable");
const forPages = ["--cache-control", "public, max-age=0, s-maxage=31536000, must-revalidate", "--delete"];
upload(path.join(site, "life/data"), "life/data", "--content-type", "application/json", ...forPages);
upload(site, "", "--exclude", "_next/static/*", "--exclude", "life/data/*", "--exclude", "live/*", ...forPages);
run("aws", "cloudfront", "create-invalidation", "--distribution-id", DISTRIBUTION_ID, "--paths", "/*", "--no-cli-pager");
if (problems.length) throw new Error(`The site is online with older facts, because this did not work: ${problems.join(", ")}`);

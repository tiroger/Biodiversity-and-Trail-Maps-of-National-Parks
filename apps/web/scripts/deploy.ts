import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { Resolver } from "node:dns/promises";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { loadEnvFile } from "node:process";

/**
 * npm run deploy - for changes to the AWS setup or its keys. Terraform shows
 * what it would change and asks first, and then the last commit goes online.
 * Changes to the site alone need none of this: GitHub publishes every merge.
 */
const root = path.join(import.meta.dirname, "../../..");
const terraform = ["-chdir=infrastructure/terraform/environments/prod"];
if (existsSync(path.join(root, ".env"))) loadEnvFile(path.join(root, ".env"));
// The same region as in Terraform.
process.env.AWS_REGION = "us-east-1";
const run = (command: string, ...args: string[]) => { execFileSync(command, args, { cwd: root, stdio: "inherit" }); };
const read = (command: string, ...args: string[]) => execFileSync(command, args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] }).trim();
const stop = (message: string): never => { console.error(`\n${message}`); process.exit(1); };

if (read("git", "status", "--porcelain")) stop("Commit your changes first. Only what is committed goes online.");
run("npm", "run", "build:functions", "-w", "web");

const { NPS_API_KEY, RECREATIONS_GOVERNMENT_API_KEY, MAPBOX_TOKEN, MAPBOX_TOKEN_LIVE } = process.env;
const stated = /variable "domain_name" \{[^}]*default\s*=\s*"([^"]+)"/.exec(readFileSync(path.join(root, "infrastructure/terraform/environments/prod/variables.tf"), "utf8"))![1]!;
if (!NPS_API_KEY) stop("Put NPS_API_KEY in .env first.");
if (!RECREATIONS_GOVERNMENT_API_KEY) stop("Put RECREATIONS_GOVERNMENT_API_KEY in .env first. It is free: https://ridb.recreation.gov/");
if (!MAPBOX_TOKEN_LIVE) stop(`The live site needs its own Mapbox token. At account.mapbox.com, make a public token limited to https://${stated}, put it in .env as MAPBOX_TOKEN_LIVE, and run this again.`);
// Everyone can see the live token in the page, so it must not work anywhere else. Mapbox gives
// everyone the same saved answer, so each try is made unique, and one refusal shows there is a limit.
const elsewhere = await Promise.all([1, 2, 3, 4].map(async () => (await fetch(`https://api.mapbox.com/v4/mapbox.mapbox-terrain-v2.json?secure&access_token=${MAPBOX_TOKEN_LIVE}&fresh=${Math.random()}`, { headers: { Referer: "https://example.com/" } })).status));
if (MAPBOX_TOKEN_LIVE === MAPBOX_TOKEN || !elsewhere.includes(403)) stop(`MAPBOX_TOKEN_LIVE also works on other sites. Make a new token limited to https://${stated}.`);

// Terraform hands these to AWS and keeps no copy, so it cannot see when one changes. The number, made from each key, tells it.
const version = (key: string) => createHash("sha256").update(key).digest().readUInt32BE() >>> 1;
process.env.TF_VAR_nps_api_key = NPS_API_KEY;
process.env.TF_VAR_recreation_api_key = RECREATIONS_GOVERNMENT_API_KEY;
process.env.TF_VAR_mapbox_token = MAPBOX_TOKEN_LIVE;
process.env.TF_VAR_keys_version = JSON.stringify({ nps_api_key: version(NPS_API_KEY!), recreation_api_key: version(RECREATIONS_GOVERNMENT_API_KEY!), mapbox_token: version(MAPBOX_TOKEN_LIVE!) });

run("terraform", ...terraform, "init", "-backend-config=backend.hcl");
// "npm run deploy -- --plan" only shows what would change.
if (process.argv.includes("--plan")) { run("terraform", ...terraform, "plan"); process.exit(0); }
if (spawnSync("terraform", [...terraform, "apply"], { cwd: root, stdio: "inherit" }).status !== 0) stop("Terraform stopped, so nothing was put online.");
const output = (name: string) => read("terraform", ...terraform, "output", "-raw", name);
const address = output("address");

const work = output("work_bucket");
run("aws", "s3", "sync", "data/build", `s3://${work}/data`, "--exclude", "*", "--include", "nps.json", "--include", "boundaries.json", "--include", "species.json", "--include", "pictures.json", "--include", "colors.json", "--only-show-errors");

const host = new URL(address).hostname;
const target = output("delivery_address");
// Asks a public name server, because this computer may remember that the address did not exist.
const names = new Resolver();
names.setServers(["1.1.1.1"]);
if (!(await names.resolveCname(host).catch((): string[] => [])).includes(target)) stop(`Everything is ready. In the domain's DNS, add a CNAME record for ${host} that points to ${target}. Then run this again to put the site online.`);

run("node", "apps/web/scripts/release.ts");

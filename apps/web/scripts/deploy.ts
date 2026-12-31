import { execFileSync, spawnSync } from "node:child_process";
import { Resolver } from "node:dns/promises";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { loadEnvFile } from "node:process";

/**
 * npm run deploy - puts the last commit on AWS. Terraform shows what it would
 * change and asks first. AWS then builds the pages itself, the same way it
 * does every night.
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
run("terraform", ...terraform, "init", "-backend-config=backend.hcl");
if (spawnSync("terraform", [...terraform, "apply"], { cwd: root, stdio: "inherit" }).status !== 0) stop("Terraform stopped, so nothing was put online.");
const output = (name: string) => read("terraform", ...terraform, "output", "-raw", name);
const address = output("address");

const { NPS_API_KEY, MAPBOX_TOKEN, MAPBOX_TOKEN_LIVE } = process.env;
if (!NPS_API_KEY) stop("Put NPS_API_KEY in .env first.");
if (!MAPBOX_TOKEN_LIVE) stop(`The live site needs its own Mapbox token. At account.mapbox.com, make a public token limited to ${address}, put it in .env as MAPBOX_TOKEN_LIVE, and run this again.`);
// Everyone can see the live token in the page, so it must not work anywhere else. Mapbox gives
// everyone the same saved answer, so each try is made unique, and one refusal shows there is a limit.
const elsewhere = await Promise.all([1, 2, 3, 4].map(async () => (await fetch(`https://api.mapbox.com/v4/mapbox.mapbox-terrain-v2.json?secure&access_token=${MAPBOX_TOKEN_LIVE}&fresh=${Math.random()}`, { headers: { Referer: "https://example.com/" } })).status));
if (MAPBOX_TOKEN_LIVE === MAPBOX_TOKEN || !elsewhere.includes(403)) stop(`MAPBOX_TOKEN_LIVE also works on other sites. Make a new token limited to ${address}.`);
for (const [name, type, value] of [["nps-api-key", "SecureString", NPS_API_KEY], ["mapbox-token", "String", MAPBOX_TOKEN_LIVE]] as const) {
  // Through a file only this account can read, so a key is never in the list of running programs.
  const folder = mkdtempSync(path.join(tmpdir(), "park-journal-"));
  try {
    const file = path.join(folder, "setting.json");
    writeFileSync(file, JSON.stringify({ Name: `${output("settings_path")}/${name}`, Type: type, Value: value, Overwrite: true }), { mode: 0o600 });
    execFileSync("aws", ["ssm", "put-parameter", "--cli-input-json", `file://${file}`], { stdio: ["ignore", "ignore", "inherit"] });
  } finally {
    rmSync(folder, { recursive: true });
  }
}

const work = output("work_bucket");
const code = path.join(root, "apps/web/.aws/code.zip");
run("git", "archive", "--format=zip", `--output=${code}`, "HEAD");
run("aws", "s3", "cp", code, `s3://${work}/code.zip`, "--only-show-errors");
run("aws", "s3", "sync", "data/build", `s3://${work}/data`, "--exclude", "*", "--include", "nps.json", "--include", "boundaries.json", "--include", "species.json", "--include", "pictures.json", "--include", "colors.json", "--only-show-errors");

const build = read("aws", "codebuild", "start-build", "--project-name", output("build_project"), "--query", "build.id", "--output", "text");
console.log("AWS is building the pages. This takes a few minutes.");
for (let status = "IN_PROGRESS"; status !== "SUCCEEDED";) {
  await new Promise((resolve) => setTimeout(resolve, 10_000));
  status = read("aws", "codebuild", "batch-get-builds", "--ids", build, "--query", "builds[0].buildStatus", "--output", "text");
  if (!["IN_PROGRESS", "SUCCEEDED"].includes(status)) stop(`The build ended as ${status}. See ${build} in CodeBuild.`);
}
const answer = read("aws", "lambda", "invoke", "--function-name", output("notices_function"), "--query", "FunctionError", "--output", "text", "/dev/null");
if (answer !== "None") stop("The pages are online, but the notices could not be checked. See the function's log.");

const host = new URL(address).hostname;
const target = output("delivery_address");
// Asks a public name server, because this computer may remember that the address did not exist.
const names = new Resolver();
names.setServers(["1.1.1.1"]);
if (!(await names.resolveCname(host).catch((): string[] => [])).includes(target)) stop(`The site is ready. In the domain's DNS, add a CNAME record for ${host} that points to ${target}. Then run this again to check it.`);

for (const [page, expected] of [["/", "Park Journal"], ["/parks/yell", "Yellowstone"], ["/life/data/yell", "Bison"], ["/live/notices.json", "checked_at"], ["/api/journal", '"account":"out"']] as const) {
  const response = await fetch(address + page);
  const good = response.ok && (await response.text()).includes(expected);
  console.log(`${good ? "Works" : "DOES NOT WORK"}: ${page}`);
  if (!good) process.exitCode = 1;
}
console.log(`\n${address}`);

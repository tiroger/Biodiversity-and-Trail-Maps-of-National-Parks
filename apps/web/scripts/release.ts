import { execFileSync } from "node:child_process";
import path from "node:path";

/**
 * Puts the last commit online: AWS builds the pages, then the two functions get
 * their new code. GitHub runs this after every merge, and `npm run deploy` ends
 * with it. It uses nothing from node_modules, so that no package can use its
 * access to AWS, and it prints nothing from AWS, because GitHub's logs are public.
 */
const root = path.join(import.meta.dirname, "../../..");
const name = "park-journal-prod";
const address = "https://nationalparks.cyclingscientist.com";
process.env.AWS_REGION = "us-east-1";
const read = (command: string, ...args: string[]) => execFileSync(command, args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] }).trim();
const stop = (message: string): never => { console.error(`\n${message}`); process.exit(1); };
const pause = (seconds: number) => new Promise((resolve) => setTimeout(resolve, seconds * 1000));

const work = `${name}-work-${read("aws", "sts", "get-caller-identity", "--query", "Account", "--output", "text")}`;
const code = path.join(root, "apps/web/.aws/code.zip");
read("git", "archive", "--format=zip", `--output=${code}`, "HEAD");
read("aws", "s3", "cp", code, `s3://${work}/code.zip`, "--only-show-errors");

const build = read("aws", "codebuild", "start-build", "--project-name", name, "--query", "build.id", "--output", "text");
console.log("AWS is building the pages. This takes a few minutes.");
for (let status = "IN_PROGRESS"; status !== "SUCCEEDED";) {
  await pause(10);
  status = read("aws", "codebuild", "batch-get-builds", "--ids", build, "--query", "builds[0].buildStatus", "--output", "text");
  if (!["IN_PROGRESS", "SUCCEEDED"].includes(status)) stop(`The build ended as ${status}. See ${build} in CodeBuild.`);
}

for (const part of ["server", "notices"]) {
  const zip = path.join(root, `apps/web/.aws/${part}.zip`);
  read("zip", "-jqX", "-FS", zip, `apps/web/.aws/functions/${part}.js`);
  read("aws", "lambda", "update-function-code", "--function-name", `${name}-${part}`, "--zip-file", `fileb://${zip}`, "--query", "LastUpdateStatus", "--output", "text");
  read("aws", "lambda", "wait", "function-updated", "--function-name", `${name}-${part}`);
}
const failed = read("aws", "lambda", "invoke", "--function-name", `${name}-notices`, "--query", "FunctionError", "--output", "text", "/dev/null");
if (failed !== "None") stop("The pages are online, but the notices could not be checked. See the function's log.");

for (const [page, expected] of [["/", "Park Journal"], ["/parks/yell", "Yellowstone"], ["/camp", "Where shall we camp?"], ["/life/data/yell", "Bison"], ["/live/notices.json", "checked_at"], ["/api/journal", '"account":"out"']] as const) {
  const response = await fetch(address + page);
  const good = response.ok && (await response.text()).includes(expected);
  console.log(`${good ? "Works" : "DOES NOT WORK"}: ${page}`);
  if (!good) process.exitCode = 1;
}
console.log(`\n${address}`);

import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import { existsSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

/**
 * Runs the site on this computer for the home network, and keeps it up to date.
 *
 *   npm run build        builds the site next to the one that is running
 *   npm run start:home   runs the newest build. Once a day it downloads the
 *                        park facts, builds again and changes over.
 *
 * There are two folders, so a build never touches the site in use.
 */
const web = path.join(import.meta.dirname, "..");
const root = path.join(web, "../..");
const facts = path.join(root, "data/build/nps.json");
const HOUR = 3_600_000;
const FOLDERS = [".home-a", ".home-b"] as const;
type Folder = (typeof FOLDERS)[number];

/** When something was last finished, or 0. */
const age = (file: string) => (existsSync(file) ? statSync(file).mtimeMs : 0);
const finished = (folder: Folder) => age(path.join(web, folder, "finished"));
const newest = (): Folder => (finished(FOLDERS[1]) > finished(FOLDERS[0]) ? FOLDERS[1] : FOLDERS[0]);
const other = (folder: Folder): Folder => (folder === FOLDERS[0] ? FOLDERS[1] : FOLDERS[0]);

function build(): boolean {
  const folder = finished(newest()) ? other(newest()) : FOLDERS[0];
  rmSync(path.join(web, folder, "finished"), { force: true });
  const { status } = spawnSync("npx", ["next", "build"], { cwd: web, stdio: "inherit", env: { ...process.env, SITE_FOLDER: folder } });
  if (status === 0) writeFileSync(path.join(web, folder, "finished"), "");
  return status === 0;
}

function run() {
  let site: ChildProcess | undefined;
  let running: Folder | undefined;
  let updating = false;
  let triedAt = 0;

  const start = () => {
    running = newest();
    site = spawn(process.execPath, [path.join(root, "node_modules/next/dist/bin/next"), "start", "-H", "0.0.0.0", "-p", "3000"], {
      cwd: web, stdio: "inherit", env: { ...process.env, SITE_FOLDER: running, FAMILY_FILE: path.join(root, "data/family/home.sqlite") },
    });
    site.once("exit", (code) => process.exit(code ?? 1));
  };
  const changeOver = () => {
    site?.removeAllListeners("exit");
    site?.once("exit", start);
    site?.kill();
  };
  const update = () => {
    updating = true;
    triedAt = Date.now();
    console.log("Downloading today's park facts.");
    // At low priority, so whoever is using the computer does not notice.
    spawn("nice", ["-n", "15", "sh", "-c", "npm run --silent refresh && npm run --silent build"], { cwd: root, stdio: ["ignore", "ignore", "inherit"] }).once("exit", (code) => {
      updating = false;
      console.log(code === 0 ? "The site has today's facts." : "The facts could not be updated. The site keeps the ones it has, and tries again in an hour.");
    });
  };
  const look = () => {
    if (!updating && newest() !== running) changeOver();
    if (!updating && Date.now() - age(facts) > 20 * HOUR && Date.now() - triedAt > HOUR) update();
  };

  if (!finished(newest()) && !build()) process.exit(1);
  start();
  look();
  setInterval(look, 60_000);
  for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, () => { site?.removeAllListeners("exit"); site?.once("exit", () => process.exit(0)); site?.kill(); });
}

if (process.argv[2] === "build") process.exit(build() ? 0 : 1);
else run();

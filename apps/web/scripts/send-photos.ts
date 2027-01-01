import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { createInterface } from "node:readline/promises";

import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { S3Client } from "@aws-sdk/client-s3";
import { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import type { LoosePhoto } from "@parks/core/album";
import { PICTURE_SIZES, type PictureSize } from "@parks/core/records";

import { photoStore } from "../lib/server/photo-store.ts";

/**
 * npm run photos:send - sends the copies in data/family/album to the family's
 * private storage on AWS, after a yes. A photo that was left out, here or on
 * the live site, is never sent. Add "-- --count" to only count them.
 */
const root = path.join(import.meta.dirname, "../../..");
const stop = (message: string): never => { console.error(`\n${message}`); process.exit(1); };
const album = path.join(path.dirname(process.env.FAMILY_FILE ?? path.join(root, "data/family/home.sqlite")), "album");
if (!existsSync(path.join(album, "photos.json"))) stop("There are no copies yet. Run npm run photos first.");

const made = JSON.parse(execFileSync("terraform", ["-chdir=infrastructure/terraform/environments/prod", "output", "-json"], { cwd: root, encoding: "utf8" })) as Record<string, { value: unknown }>;
const bucket = made.photos_bucket?.value as string | undefined;
if (!bucket) stop("There is no storage for photos on AWS yet. npm run deploy makes it.");
const families = made.families!.value as string[];
const family = process.argv.slice(2).find((word) => !word.startsWith("--")) ?? (families.length === 1 ? families[0]! : stop(`Say whose photos these are: ${families.join(" or ")}`));
if (!families.includes(family)) stop(`There is no family called ${family}.`);

const region = "us-east-1";
const store = photoStore({ table: made.family_table!.value as string, bucket: bucket! }, family, DynamoDBDocumentClient.from(new DynamoDBClient({ region })), new S3Client({ region }));
const { photos } = JSON.parse(readFileSync(path.join(album, "photos.json"), "utf8")) as { photos: LoosePhoto[] };
const here = existsSync(path.join(album, "left-out.json")) ? JSON.parse(readFileSync(path.join(album, "left-out.json"), "utf8")) as string[] : [];
const [there, leftOut] = await Promise.all([store.list(), store.leftOut()]);
const [sent, unwanted] = [new Set(there.map(({ id }) => id)), new Set([...here, ...leftOut])];
const next = photos.filter(({ id }) => !sent.has(id) && !unwanted.has(id));
const drop = here.filter((id) => sent.has(id));

const file = (id: string, size: PictureSize) => path.join(album, `${id}-${size}.jpg`);
const bytes = (await Promise.all(next.flatMap(({ id }) => PICTURE_SIZES.map(async (size) => (await stat(file(id, size))).size)))).reduce((sum, size) => sum + size, 0);
console.log(`${sent.size} photos are on AWS. ${next.length} more to send (${Math.round(bytes / 1e6)} MB)${drop.length ? `, and ${drop.length} to delete there because they were left out` : ""}.`);
if (process.argv.includes("--count") || !(next.length + drop.length)) process.exit(0);
const ask = createInterface({ input: process.stdin, output: process.stdout });
if ((await ask.question(`Send them to the private storage of "${family}"? Type yes: `)).trim() !== "yes") stop("Nothing was sent.");
ask.close();

if (drop.length) await store.leaveOut(drop);
let [done, failed] = [0, 0];
const queue = [...next];
await Promise.all(Array.from({ length: 5 }, async () => {
  for (let photo = queue.shift(); photo; photo = queue.shift()) {
    const { id } = photo;
    try {
      const [tiny, small, large] = await Promise.all(PICTURE_SIZES.map((size) => readFile(file(id, size))));
      await store.add(photo, { tiny: tiny!, small: small!, large: large! });
      if (++done % 25 === 0) console.log(`${done} of ${next.length}`);
    } catch (error) {
      if (!failed++) console.error(`One could not be sent: ${(error as Error).message}`);
    }
  }
}));
console.log(`${done} photos sent.${failed ? ` ${failed} could not be sent. Run this again to try those.` : ""}`);
process.exit(failed ? 1 : 0);

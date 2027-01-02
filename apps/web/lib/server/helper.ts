import "server-only";

import { openFacts } from "@parks/core/open";
import { unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import type { DatabaseSync } from "node:sqlite";
import type { Readable } from "node:stream";

import type { HelperAnswer, Question } from "../helper-answer";

/** Questions one family can ask in a day. It keeps the cost to a few dollars a month at most, also if someone else got hold of a signed-in device. */
export const MOST_IN_A_DAY = 10;

/** The helper is there only where a model is set: on AWS by Terraform, at home by hand. */
export const helperIsOn = () => Boolean(process.env.HELPER_MODEL);

const HOUR = 3_600_000;
let facts: { db: Promise<DatabaseSync>; until: number } | undefined;
/** The park facts as of last night. On AWS they are one file in a bucket, at home the file that build:facts made. */
export function helperFacts(now = Date.now()): Promise<DatabaseSync> {
  if (!facts || facts.until < now) {
    const last = facts?.db;
    const db = load(process.env.HELPER_FACTS_BUCKET);
    facts = { db, until: now + HOUR };
    // By then, no answer still reads the last one.
    if (last) void db.then(() => setTimeout(() => void last.then((old) => old.close(), () => {}), 60_000).unref(), () => {});
    db.catch(() => { facts = undefined; });
  }
  return facts.db;
}
async function load(bucket: string | undefined): Promise<DatabaseSync> {
  if (!bucket) return openFacts(path.join(process.cwd(), "../../data/build/helper-facts.sqlite"));
  const { GetObjectCommand, S3Client } = await import("@aws-sdk/client-s3");
  const { Body } = await new S3Client().send(new GetObjectCommand({ Bucket: bucket, Key: "data/helper-facts.sqlite" }));
  const file = `/tmp/helper-facts-${Date.now()}.sqlite`;
  await writeFile(file, Body as Readable);
  const db = openFacts(file);
  db.prepare("SELECT count(*) FROM park").get();
  // It stays open and readable. Its place is free again once it is closed, or /tmp would fill up hour by hour.
  await unlink(file);
  return db;
}

export async function askHelper(question: Question): Promise<HelperAnswer | null> {
  const [{ AnthropicBedrock }, { askParkHelper }, db] = await Promise.all([import("@anthropic-ai/bedrock-sdk"), import("./park-helper"), helperFacts()]);
  return askParkHelper(question, {
    client: new AnthropicBedrock({ awsRegion: process.env.AWS_REGION ?? "us-east-1" }), model: process.env.HELPER_MODEL!, facts: db,
    onUse: (use) => console.log("[helper]", JSON.stringify(use)),
  });
}

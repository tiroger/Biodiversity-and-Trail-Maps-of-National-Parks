import "server-only";

import { openFacts } from "@parks/core/open";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import type { DatabaseSync } from "node:sqlite";

import type { HelperAnswer, Question } from "../helper-answer";

/** Questions one family can ask in a day. It keeps the cost to cents, also if someone else got hold of a signed-in device. */
export const MOST_IN_A_DAY = 30;

/** The camp helper is there only where a model is set: on AWS by Terraform, at home by hand. */
export const helperIsOn = () => Boolean(process.env.HELPER_MODEL);

const HOUR = 3_600_000;
let facts: { db: Promise<DatabaseSync>; until: number } | undefined;
/** The campgrounds as of last night. On AWS they are one small file in a bucket, at home the file that build:facts made. */
function campFacts(now = Date.now()): Promise<DatabaseSync> {
  if (!facts || facts.until < now) {
    const db = load(process.env.HELPER_FACTS_BUCKET);
    facts = { db, until: now + HOUR };
    db.catch(() => { facts = undefined; });
  }
  return facts.db;
}
async function load(bucket: string | undefined): Promise<DatabaseSync> {
  if (!bucket) return openFacts(path.join(process.cwd(), "../../data/build/camp-facts.sqlite"));
  const { GetObjectCommand, S3Client } = await import("@aws-sdk/client-s3");
  const { Body } = await new S3Client().send(new GetObjectCommand({ Bucket: bucket, Key: "data/camp-facts.sqlite" }));
  const file = `/tmp/camp-facts-${Date.now()}.sqlite`;
  await writeFile(file, await Body!.transformToByteArray());
  return openFacts(file);
}

export async function askHelper(question: Question): Promise<HelperAnswer | null> {
  const [{ AnthropicBedrockMantle }, { askCampHelper }, db] = await Promise.all([import("@anthropic-ai/bedrock-sdk"), import("./camp-helper"), campFacts()]);
  return askCampHelper(question, {
    client: new AnthropicBedrockMantle({ awsRegion: process.env.AWS_REGION ?? "us-east-1" }), model: process.env.HELPER_MODEL!, facts: db,
    onUse: (use) => console.log("[helper]", JSON.stringify(use)),
  });
}

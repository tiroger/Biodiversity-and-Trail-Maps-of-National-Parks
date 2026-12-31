import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { GetParameterCommand, SSMClient } from "@aws-sdk/client-ssm";

import { checkNotices } from "./notices";

const storage = new S3Client();
const settings = new SSMClient();

/** Runs every hour in AWS Lambda. If NPS does not answer it fails, and the last notices stay where they are. */
export async function handler() {
  const { NPS_CODES = "", NPS_KEY_NAME, PAGES_BUCKET } = process.env;
  const { Parameter } = await settings.send(new GetParameterCommand({ Name: NPS_KEY_NAME, WithDecryption: true }));
  const notices = await checkNotices(NPS_CODES.split(","), Parameter!.Value!);
  await storage.send(new PutObjectCommand({
    Bucket: PAGES_BUCKET, Key: "live/notices.json", Body: JSON.stringify(notices), ContentType: "application/json", CacheControl: "public, max-age=60, s-maxage=300",
  }));
  // Terraform's alarm counts these lines.
  console.log("notices checked", notices.checked_at);
}

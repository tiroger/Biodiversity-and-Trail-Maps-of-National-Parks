import "server-only";

import { createSign } from "node:crypto";

import { GetParameterCommand, SSMClient } from "@aws-sdk/client-ssm";

import type { PhotoPass } from "./family";
import { photoFolder } from "./photo-store";

export type PhotoSettings = { bucket: string; /** CloudFront's name for the public half of the key. */ keyId: string; /** Where the private half is kept. */ keyName: string; address: string };

/** The names CloudFront looks for. */
export const PASS_COOKIES = ["CloudFront-Policy", "CloudFront-Signature", "CloudFront-Key-Pair-Id"];
/** Long enough for an evening with the album. A lost phone's pass is worthless after this. */
const SECONDS = 12 * 60 * 60;

let key: Promise<string> | undefined;
async function fetchKey(name: string): Promise<string> {
  const { Parameter } = await new SSMClient().send(new GetParameterCommand({ Name: name, WithDecryption: true }));
  if (!Parameter?.Value) throw new Error("The key for the photos is missing");
  return Parameter.Value;
}

/** Opens one family's folder, and nothing else, until a set time. CloudFront checks the signature on every picture. */
export async function photoPass({ keyId, keyName, address }: PhotoSettings, familyId: string, readKey = fetchKey, now = Date.now()): Promise<PhotoPass> {
  key ??= readKey(keyName);
  const pem = await key.catch((error: unknown) => { key = undefined; throw error; });
  const folder = `/${photoFolder(familyId)}`;
  const policy = JSON.stringify({ Statement: [{ Resource: `${address}${folder}*`, Condition: { DateLessThan: { "AWS:EpochTime": Math.floor(now / 1000) + SECONDS } } }] });
  // CloudFront defines this: RSA with SHA-1, and three letters that a cookie can hold.
  const signature = createSign("RSA-SHA1").update(policy).sign(pem);
  return { folder, seconds: SECONDS, cookies: { "CloudFront-Policy": letters(Buffer.from(policy)), "CloudFront-Signature": letters(signature), "CloudFront-Key-Pair-Id": keyId } };
}
const letters = (bytes: Buffer) => bytes.toString("base64").replaceAll("+", "-").replaceAll("=", "_").replaceAll("/", "~");

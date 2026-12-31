import { createVerify, generateKeyPairSync } from "node:crypto";

import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DeleteObjectsCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { BatchWriteCommand, DynamoDBDocumentClient, QueryCommand } from "@aws-sdk/lib-dynamodb";
import { expect, it, vi } from "vitest";

import { awsHome } from "@/lib/server/aws";
import type { FamilyHome } from "@/lib/server/family";
import { photoPass } from "@/lib/server/photo-pass";
import { photoStore } from "@/lib/server/photo-store";
import { Visit } from "@/lib/server/visit";

const id = (n: number) => n.toString(16).padStart(24, "0");
const photo = (n: number) => ({ id: id(n), park_id: "pinn", taken_at: "2025-04-03T09:00:00", width: 1600, height: 1200, favorite: false });
const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048, publicKeyEncoding: { type: "spki", format: "pem" }, privateKeyEncoding: { type: "pkcs1", format: "pem" } });
const settings = { bucket: "photos", keyId: "K1", keyName: "/key", address: "https://parks.test" };
const bytes = (cookie: string) => Buffer.from(cookie.replaceAll("-", "+").replaceAll("_", "=").replaceAll("~", "/"), "base64");

/** Real clients, with only the sending replaced. */
function set(items: Record<string, unknown[]> = {}, s3Answer: () => unknown = () => ({})) {
  const steps: string[] = [];
  const dynamo = DynamoDBDocumentClient.from(new DynamoDBClient({ region: "us-east-1" })), s3 = new S3Client({ region: "us-east-1" });
  const stored = vi.spyOn(dynamo, "send").mockImplementation((async (command: QueryCommand | BatchWriteCommand) => {
    steps.push(command.constructor.name);
    return command instanceof QueryCommand ? { Items: command.input.ExpressionAttributeValues![":pk"] === "FAMILY#home" ? items[command.input.ExpressionAttributeValues![":sk"]] ?? [] : [] } : {};
  }) as never);
  const files = vi.spyOn(s3, "send").mockImplementation((async (command: object) => { steps.push(command.constructor.name); return s3Answer(); }) as never);
  return { store: photoStore({ table: "family", bucket: "photos" }, "home", dynamo, s3), dynamo, s3, stored, files, steps };
}

it("signs a pass that opens one family's folder and runs out", async () => {
  const { folder, cookies, seconds } = await photoPass(settings, "home", async () => privateKey, 1_700_000_000_000);
  expect([folder, seconds, cookies["CloudFront-Key-Pair-Id"]]).toEqual(["/photos/home/", 43_200, "K1"]);
  const policy = bytes(cookies["CloudFront-Policy"]!);
  expect(JSON.parse(policy.toString())).toEqual({ Statement: [{ Resource: "https://parks.test/photos/home/*", Condition: { DateLessThan: { "AWS:EpochTime": 1_700_043_200 } } }] });
  expect(createVerify("RSA-SHA1").update(policy).verify(publicKey, bytes(cookies["CloudFront-Signature"]!))).toBe(true);
  for (const name of ["*", "home/../other", "", "Home"]) await expect(photoPass(settings, name)).rejects.toThrow();
});
it("sends the pass only to the photos, and takes it back at sign-out", async () => {
  const visit = new Visit(new Request("https://parks.test/api/album"), { secure: true } as FamilyHome);
  visit.keepPhotoPass(await photoPass(settings, "home", async () => privateKey));
  const kept = visit.answer({}).headers.getSetCookie();
  expect(kept).toHaveLength(3);
  for (const cookie of kept) expect(cookie).toMatch(/; Path=\/photos; Max-Age=43200; HttpOnly; SameSite=Strict; Secure$/);
  visit.dropPhotoPass();
  for (const cookie of visit.answer({}).headers.getSetCookie()) expect(cookie).toMatch(/^CloudFront-[\w-]+=; Path=\/photos; Max-Age=0;/);
});
it("lists only this family's copies, without storage details", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const { store } = set({ "photo_copy#": [{ pk: "FAMILY#home", sk: "photo_copy#1", type: "photo_copy", ...photo(1) }, { sk: "photo_copy#bad", type: "photo_copy" }], "left_out_photo#": [{ type: "left_out_photo", id: id(9) }] });
  expect(await store.list()).toEqual([photo(1)]);
  expect(await store.leftOut()).toEqual([id(9)]);
});
it("deletes every size before it changes the list, and keeps only the ID", async () => {
  const { store, stored, files, steps } = set();
  await store.leaveOut([id(1), id(1)]);
  expect(steps).toEqual(["DeleteObjectsCommand", "BatchWriteCommand", "BatchWriteCommand"]);
  expect(new Set((files.mock.calls[0]![0] as DeleteObjectsCommand).input.Delete!.Objects!.map(({ Key }) => Key))).toEqual(new Set(["tiny", "small", "large"].map((size) => `photos/home/${id(1)}-${size}.jpg`)));
  expect((stored.mock.calls[0]![0] as unknown as BatchWriteCommand).input.RequestItems!.family).toEqual([{ PutRequest: { Item: { pk: "FAMILY#home", sk: `left_out_photo#${id(1)}`, type: "left_out_photo", id: id(1) } } }]);
  expect((stored.mock.calls[1]![0] as unknown as BatchWriteCommand).input.RequestItems!.family).toEqual([{ DeleteRequest: { Key: { pk: "FAMILY#home", sk: `photo_copy#${id(1)}` } } }]);
  const stuck = set({}, () => ({ Errors: [{ Key: "x" }] }));
  await expect(stuck.store.leaveOut([id(1)])).rejects.toThrow("could not be deleted");
  expect(stuck.stored).not.toHaveBeenCalled();
});
it("lists a photo only after all its pictures are there", async () => {
  const { store, files, steps } = set();
  const pictures = { tiny: new Uint8Array(1), small: new Uint8Array(2), large: new Uint8Array(3) };
  await store.add(photo(1), pictures);
  expect(steps).toEqual(["PutObjectCommand", "PutObjectCommand", "PutObjectCommand", "BatchWriteCommand"]);
  expect((files.mock.calls[0]![0] as PutObjectCommand).input).toMatchObject({ Key: `photos/home/${id(1)}-tiny.jpg`, ContentType: "image/jpeg", CacheControl: expect.stringContaining("private") });
  await expect(store.add({ ...photo(1), id: "../secret" }, pictures)).rejects.toThrow();
});
it("has no album where Terraform has not made the storage", () => {
  const { dynamo, s3 } = set();
  const make = (photos?: typeof settings) => awsHome({ table: "family", userPool: "us-east-1_Example", client: "client", photos }, undefined, dynamo, async () => ({ sub: "s1" }), s3);
  expect(make().album("home")).toBeNull();
  expect(make(settings).album("home")?.pass).toBeTypeOf("function");
});

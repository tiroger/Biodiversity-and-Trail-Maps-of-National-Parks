import { DeleteObjectsCommand, PutObjectCommand, type S3Client } from "@aws-sdk/client-s3";
import { BatchWriteCommand, type BatchWriteCommandInput, type DynamoDBDocumentClient, paginateQuery } from "@aws-sdk/lib-dynamodb";
import type { LoosePhoto } from "@parks/core/album";
import { LeftOutPhoto, PhotoCopy, PICTURE_SIZES, type PictureSize, recordKey } from "@parks/core/records";

/** One family's folder in the bucket, and in the address of its pictures. */
export function photoFolder(familyId: string): string {
  if (!/^[a-z0-9-]{1,40}$/.test(familyId)) throw new Error("This family's name cannot be a folder");
  return `photos/${familyId}/`;
}
type Writes = NonNullable<BatchWriteCommandInput["RequestItems"]>[string];

/**
 * The family's photos on AWS: the pictures in S3 and the list of them in
 * DynamoDB. The website's server lists them and leaves some out. Only
 * scripts/send-photos.ts, on the family's own computer, adds any.
 */
export function photoStore({ table, bucket }: { table: string; bucket: string }, familyId: string, dynamo: DynamoDBDocumentClient, s3: S3Client) {
  const file = (id: string, size: PictureSize) => `${photoFolder(familyId)}${id}-${size}.jpg`;

  async function all<T>(type: "photo_copy" | "left_out_photo", read: (item: unknown) => { success: boolean; data?: T }): Promise<T[]> {
    const { pk, sk } = recordKey(familyId, { type, id: "" });
    const found: T[] = [];
    for await (const page of paginateQuery({ client: dynamo }, {
      TableName: table, ConsistentRead: true, KeyConditionExpression: "pk = :pk AND begins_with(sk, :sk)", ExpressionAttributeValues: { ":pk": pk, ":sk": sk },
    })) for (const item of page.Items ?? []) {
      const { success, data } = read(item);
      if (success) found.push(data!);
      else console.error("[photos] a stored record could not be read", item.sk);
    }
    return found;
  }
  /** DynamoDB takes 25 at a time, and may leave some for another try. */
  async function write(requests: Writes) {
    for (let start = 0; start < requests.length; start += 25) {
      let left: BatchWriteCommandInput["RequestItems"] = { [table]: requests.slice(start, start + 25) };
      for (let attempt = 0; left?.[table]?.length; attempt++) {
        if (attempt === 6) throw new Error("DynamoDB is too busy to save the photos");
        if (attempt) await new Promise((resolve) => setTimeout(resolve, 50 * 2 ** attempt));
        left = (await dynamo.send(new BatchWriteCommand({ RequestItems: left }))).UnprocessedItems;
      }
    }
  }

  return {
    list: (): Promise<LoosePhoto[]> => all("photo_copy", (item) => PhotoCopy.omit({ type: true }).safeParse(item)),
    leftOut: async (): Promise<string[]> => (await all("left_out_photo", (item) => LeftOutPhoto.safeParse(item))).map(({ id }) => id),
    /** The pictures go first. If that fails, the photo is still listed and can be left out again. */
    async leaveOut(ids: string[]) {
      const files = ids.flatMap((id) => PICTURE_SIZES.map((size) => ({ Key: file(id, size) })));
      for (let start = 0; start < files.length; start += 1000) {
        const { Errors } = await s3.send(new DeleteObjectsCommand({ Bucket: bucket, Delete: { Objects: files.slice(start, start + 1000), Quiet: true } }));
        if (Errors?.length) throw new Error(`${Errors.length} pictures could not be deleted`);
      }
      const gone = [...new Set(ids)];
      await write(gone.map((id): Writes[number] => ({ PutRequest: { Item: { ...recordKey(familyId, { type: "left_out_photo", id }), type: "left_out_photo", id } } })));
      await write(gone.map((id): Writes[number] => ({ DeleteRequest: { Key: recordKey(familyId, { type: "photo_copy", id }) } })));
    },
    /** The list comes last, so it never names a picture that is not there. */
    async add(photo: LoosePhoto, pictures: Record<PictureSize, Uint8Array>) {
      const copy = PhotoCopy.parse({ ...photo, type: "photo_copy" });
      await Promise.all(PICTURE_SIZES.map((size) => s3.send(new PutObjectCommand({
        Bucket: bucket, Key: file(copy.id, size), Body: pictures[size], ContentType: "image/jpeg", CacheControl: "private, max-age=604800, immutable",
      }))));
      await write([{ PutRequest: { Item: { ...recordKey(familyId, copy), ...copy } } }]);
    },
  };
}

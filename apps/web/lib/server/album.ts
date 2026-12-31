import "server-only";

import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import { Photo, PhotoId } from "@parks/core/records";
import { z } from "zod";

import { type Album, PICTURE_SIZES } from "./family";

const List = z.object({ photos: z.array(Photo.pick({ id: true, park_id: true, taken_at: true, width: true, height: true, favorite: true })) });
const LeftOut = z.array(PhotoId);
const missing = (error: unknown) => (error as NodeJS.ErrnoException).code === "ENOENT";

/**
 * The album folder on this computer. The Mac helper in `tools/photo-helper` puts
 * the copies there and lists them in `photos.json`. Only this file writes
 * `left-out.json`, so the two never overwrite each other's work.
 */
export function fileAlbum(folder: string): Album {
  const file = (name: string) => path.join(folder, name);
  const read = async <T>(name: string, shape: z.ZodType<T>, none: T): Promise<T> => {
    try {
      return shape.parse(JSON.parse(await readFile(file(name), "utf8")));
    } catch (error) {
      if (missing(error)) return none;
      throw error;
    }
  };
  let writing = Promise.resolve();
  return {
    async list() {
      const [{ photos }, left] = await Promise.all([read("photos.json", List, { photos: [] }), read("left-out.json", LeftOut, [])]);
      const gone = new Set(left);
      return photos.filter((photo) => !gone.has(photo.id));
    },
    async picture(id, size) {
      try {
        // The ID is checked again here, because it becomes the name of a file.
        return new Uint8Array(await readFile(file(`${PhotoId.parse(id)}-${size}.jpg`)));
      } catch (error) {
        if (missing(error)) return null;
        throw error;
      }
    },
    leaveOut(ids) {
      const work = writing.then(async () => {
        await mkdir(folder, { recursive: true, mode: 0o700 });
        const all = [...new Set([...await read("left-out.json", LeftOut, []), ...ids.map((id) => PhotoId.parse(id))])];
        await writeFile(file("left-out.json.tmp"), JSON.stringify(all), { mode: 0o600 });
        await rename(file("left-out.json.tmp"), file("left-out.json"));
        await Promise.all(ids.flatMap((id) => PICTURE_SIZES.map((size) => rm(file(`${id}-${size}.jpg`), { force: true }))));
      });
      writing = work.catch(() => {});
      return work;
    },
  };
}

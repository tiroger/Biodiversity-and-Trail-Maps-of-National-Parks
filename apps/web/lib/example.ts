import "server-only";

import type { AlbumPhoto } from "@/lib/album";
import { onePark } from "./facts";
import { photoCredit } from "./format";

/** One visit in the example album. */
export type ExampleVisit = { park_id: string; start_on: string; end_on: string; photos: AlbumPhoto[]; cover: number };

/** The visits and their dates are made up. The photos are public ones of each park, which the site already shows. */
const VISITS = [
  { park_id: "acad", days: ["2025-10-18", "2025-10-19"], cover: 0 },
  { park_id: "yell", days: ["2025-10-04", "2025-10-05", "2025-10-06"], cover: 4 },
  { park_id: "ever", days: ["2025-02-15", "2025-02-16"], cover: 0 },
  { park_id: "arch", days: ["2024-10-19", "2024-10-20"], cover: 0 },
  { park_id: "olym", days: ["2024-08-10", "2024-08-11"], cover: 2 },
  { park_id: "yose", days: ["2024-05-25", "2024-05-26", "2024-05-27"], cover: 0 },
];
/** NPS crops each photo to the shape it is asked for. A few shapes make the rows look like a real album. */
const SHAPES = [1.5, 1.33, 1.5, 1.7, 1.25];

/** What visitors see before they sign in. No family photo is ever part of it. */
export const exampleAlbum = (): ExampleVisit[] => VISITS.flatMap(({ park_id, days, cover }) => {
  const free = onePark(park_id)?.photos.filter(({ url }) => /^https:\/\/www\.nps\.gov\//.test(url)).slice(0, 8) ?? [];
  if (free.length < 3) return [];
  const photos = free.map(({ url, alt, credit }, i): AlbumPhoto => ({
    id: url, park_id, taken_at: `${days[Math.floor((i * days.length) / free.length)]}T12:00:00`, width: 1800, height: Math.round(1800 / SHAPES[i % SHAPES.length]!), favorite: false, alt, credit: photoCredit(credit),
  }));
  return [{ park_id, start_on: days[0]!, end_on: days.at(-1)!, photos, cover: Math.min(cover, photos.length - 1) }];
});

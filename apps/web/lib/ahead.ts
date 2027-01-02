import { parkPhoto, parkPhotos } from "./format";

const asked = new Set<string>();
/** Fetches a park's photo before it is needed, in the size that place will use. */
export function photoAhead(url: string, place: keyof typeof PLACES) {
  const key = `${place} ${url}`;
  if (asked.has(key)) return;
  asked.add(key);
  const photo = new Image();
  photo.sizes = PLACES[place];
  photo.srcset = parkPhotos(url);
  photo.src = parkPhoto(url, 1200);
}
const held = new Map<string, HTMLImageElement>();
/** Fetches one photo before it is needed, and keeps hold of it: otherwise the browser may let it go again. */
export function fileAhead(src: string) {
  if (held.has(src)) return;
  const photo = new Image();
  held.set(src, photo);
  photo.src = src;
}
/** How wide a photo is drawn on the front page's panel, and across a park's own page. */
export const PLACES = { panel: "(max-width: 64rem) 8rem, 42vw", page: "max(100vw, 130vh)" };

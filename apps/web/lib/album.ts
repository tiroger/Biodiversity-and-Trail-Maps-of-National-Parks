"use client";

import type { LoosePhoto } from "@parks/core/album";
import { useEffect, useSyncExternalStore } from "react";

import { ask } from "./account";
import { journal, useJournal } from "./journal";

/** The copies of the family's photos this site has. `null` until they are fetched, or where none are kept. */
type State = { photos: LoosePhoto[] | null; status: "waiting" | "ready" | "none" | "unreachable" };
let state: State = { photos: null, status: "waiting" };
const NOTHING = state;
const listeners = new Set<() => void>();
function set(next: State) {
  state = next;
  for (const listener of listeners) listener();
}

/** Where CloudFront keeps this family's pictures. Empty at home, where the server gives them itself. */
let folder = "";

async function fetchPhotos() {
  const { body } = await ask<{ account?: string; photos?: LoosePhoto[] | null; folder?: string }>("album", "GET");
  if (body?.account !== "in") {
    if (!state.photos) set({ photos: null, status: "unreachable" });
    // Signed out somewhere else. The journal finds out the same way, and shows the way in.
    if (body?.account === "out") void journal.sync();
    return;
  }
  folder = body.folder ?? "";
  // The same list again would only make the page work for nothing.
  if (body.photos && state.photos && JSON.stringify(body.photos) === JSON.stringify(state.photos)) return;
  set({ photos: body.photos ?? null, status: body.photos ? "ready" : "none" });
  journal.tookPhotos(body.photos ?? []);
}

/** Deletes the site's copies of these photos. The library they came from still has them. */
export async function leaveOut(ids: string[]): Promise<boolean> {
  if (!ids.length) return true;
  const gone = new Set(ids);
  set({ ...state, photos: state.photos?.filter((photo) => !gone.has(photo.id)) ?? null });
  journal.tookPhotos(state.photos ?? []);
  const { body } = await ask<{ account?: string }>("album", "POST", { leave_out: ids });
  if (body?.account === "in") return true;
  void fetchPhotos();
  return false;
}

/** A photo in the album. The public ones in the example also say what they show and who took them. */
export type AlbumPhoto = LoosePhoto & { alt?: string; credit?: string };
const WIDTHS = { tiny: 360, small: 1000, large: 1800 };
/** The example's photos have an address for an ID. The family's own never do, and only the family's server gives them. */
export const picture = ({ id, width, height }: Pick<LoosePhoto, "id" | "width" | "height">, size: keyof typeof WIDTHS) =>
  id.startsWith("https://www.nps.gov/") ? `${id}?width=${WIDTHS[size]}&height=${Math.round((WIDTHS[size] * height) / width)}&mode=crop&quality=80` : folder ? `${folder}${id}-${size}.jpg` : `/api/picture?id=${id}&size=${size}`;

const asked = new Map<string, HTMLImageElement>();
/** Fetches and unpacks a large photo before it is needed, and holds on to the last few so they stay ready. */
export function pictureAhead(next: LoosePhoto) {
  if (asked.has(next.id)) return;
  const photo = new Image();
  photo.src = picture(next, "large");
  void photo.decode().catch(() => {});
  asked.set(next.id, photo);
  if (asked.size > 4) asked.delete(asked.keys().next().value!);
}

const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export const useAlbum = (): State => useSyncExternalStore(subscribe, () => state, () => NOTHING);

/** Fetches the list on every page, because it also says which parks the family has been to. Used once, in the header. */
export function useAlbumList() {
  const { account, shared } = useJournal();
  useEffect(() => {
    if (account === "out" || account === "off") { asked.clear(); return set(NOTHING); }
    if (!shared) return;
    const look = () => { if (document.visibilityState === "visible") void fetchPhotos(); };
    look();
    document.addEventListener("visibilitychange", look);
    // Each answer also renews the pass to the pictures, which runs out after 12 hours.
    const renew = setInterval(look, 60 * 60_000);
    return () => { clearInterval(renew); document.removeEventListener("visibilitychange", look); };
  }, [account, shared]);
}

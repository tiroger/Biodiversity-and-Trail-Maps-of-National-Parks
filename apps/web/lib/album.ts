"use client";

import type { LoosePhoto } from "@parks/core/album";
import { useEffect, useSyncExternalStore } from "react";

import { ask } from "./account";
import { useJournal } from "./journal";

/** The copies of the family's photos this site has. `null` until they are fetched, or where none are kept. */
type State = { photos: LoosePhoto[] | null; status: "waiting" | "ready" | "none" | "unreachable" };
let state: State = { photos: null, status: "waiting" };
const NOTHING = state;
const listeners = new Set<() => void>();
function set(next: State) {
  state = next;
  for (const listener of listeners) listener();
}

async function fetchPhotos() {
  const { body } = await ask<{ account?: string; photos?: LoosePhoto[] | null }>("album", "GET");
  if (body?.account !== "in") return state.photos ? undefined : set({ photos: null, status: body ? "waiting" : "unreachable" });
  // The same list again would only make the page work for nothing.
  if (body.photos && state.photos && JSON.stringify(body.photos) === JSON.stringify(state.photos)) return;
  set({ photos: body.photos ?? null, status: body.photos ? "ready" : "none" });
}

/** Deletes the site's copies of these photos. The library they came from still has them. */
export async function leaveOut(ids: string[]): Promise<boolean> {
  if (!ids.length) return true;
  const gone = new Set(ids);
  set({ ...state, photos: state.photos?.filter((photo) => !gone.has(photo.id)) ?? null });
  const { body } = await ask<{ account?: string }>("album", "POST", { leave_out: ids });
  if (body?.account === "in") return true;
  void fetchPhotos();
  return false;
}

export const picture = (id: string, size: "tiny" | "small" | "large") => `/api/picture?id=${id}&size=${size}`;

const asked = new Map<string, HTMLImageElement>();
/** Fetches and unpacks a large photo before it is needed, and holds on to the last few so they stay ready. */
export function pictureAhead(id: string) {
  if (asked.has(id)) return;
  const photo = new Image();
  photo.src = picture(id, "large");
  void photo.decode().catch(() => {});
  asked.set(id, photo);
  if (asked.size > 4) asked.delete(asked.keys().next().value!);
}

const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export function useAlbum(): State {
  const { account, shared } = useJournal();
  useEffect(() => {
    if (account === "out" || account === "off") return set(NOTHING);
    if (!shared) return;
    const look = () => { if (document.visibilityState === "visible") void fetchPhotos(); };
    look();
    document.addEventListener("visibilitychange", look);
    return () => document.removeEventListener("visibilitychange", look);
  }, [account, shared]);
  return useSyncExternalStore(subscribe, () => state, () => NOTHING);
}

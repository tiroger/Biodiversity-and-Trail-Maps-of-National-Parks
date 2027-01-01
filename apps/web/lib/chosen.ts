import { useSyncExternalStore } from "react";

/**
 * The park someone has picked. Every page shows the same one, until it is let
 * go with the cross. Where the address names a park, the address decides.
 * A fresh load of the front page starts with none.
 */
let chosen: string | null = null;
const listeners = new Set<() => void>();

export const chosenPark = () => chosen;
export function choosePark(id: string | null) {
  if (id === chosen) return;
  chosen = id;
  for (const listener of listeners) listener();
}
export const onChosenPark = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export const useChosenPark = () => useSyncExternalStore(onChosenPark, chosenPark, () => null);

/** A plant or animal to open once the tree of its park has grown. */
let wanted: string | null = null;
export const lookFor = (species: string) => { wanted = species; for (const listener of listeners) listener(); };
export const lookedFor = () => wanted;
export const found = () => { wanted = null; };
export const useLookedFor = () => useSyncExternalStore(onChosenPark, lookedFor, () => null);

/** True once the site has opened, so a page that is shown later can read its address at once. */
let inside = false;
export const isInside = () => inside;
export function arrived() { inside = true; }

/**
 * Where a link in the menu leads: to the chosen park's part of that page. On
 * the page itself, the same link goes back to where the page starts.
 */
export function wayTo(page: "/" | "/camp" | "/life" | "/album" | "/badges", park: string | null, here: boolean, treeless: readonly string[]): string {
  if (!park || here) return page;
  if (page === "/life") return treeless.includes(park) ? page : `/life/${park}`;
  return page === "/album" || page === "/camp" ? `${page}?park=${park}` : page;
}

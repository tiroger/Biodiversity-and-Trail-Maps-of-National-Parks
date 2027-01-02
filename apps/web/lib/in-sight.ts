import { calm } from "./grow";

/** Brings the map or the tree to the middle of what the open answer leaves free, so that what lights up in it can be seen. */
export function intoSight(world: HTMLElement, height = world.offsetHeight) {
  const sheet = matchMedia("(max-width: 64rem)").matches ? document.getElementById("ask-panel")?.offsetHeight ?? 0 : 0;
  const { top } = world.getBoundingClientRect();
  if (!sheet && top >= 0 && top + height <= innerHeight + 40) return;
  scrollBy({ top: top - (innerHeight - sheet - height) / 2, behavior: calm() ? "auto" : "smooth" });
}

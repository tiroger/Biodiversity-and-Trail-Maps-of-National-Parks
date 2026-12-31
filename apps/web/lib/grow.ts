export const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

type Box = { left: number; top: number; width: number; height: number };

/** The box a picture fills when all of it must fit inside another box. */
export function fitInside(outer: Box, ratio: number): Box {
  const width = Math.min(outer.width, outer.height * ratio);
  const height = width / ratio;
  return { left: outer.left + (outer.width - width) / 2, top: outer.top + (outer.height - height) / 2, width, height };
}

/**
 * Makes a picture seem to travel from one place to another. A copy flies over
 * the page while the real one, already in its new place, stays hidden.
 */
export function grow(from: Box, to: Box, pictures: string[], real: HTMLElement, host: HTMLElement = document.body) {
  if (calm() || !from.width || !to.width) return;
  const copy = document.createElement("div");
  copy.setAttribute("aria-hidden", "true");
  copy.className = "flying-photo";
  copy.style.backgroundImage = pictures.map((url) => `url(${JSON.stringify(url)})`).join(", ");
  const frame = (box: Box) => ({ left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px` });
  host.append(copy);
  real.style.visibility = "hidden";
  const land = () => { copy.remove(); real.style.visibility = ""; };
  copy.animate([frame(from), frame(to)], { duration: 560, easing: "cubic-bezier(.22, 1, .36, 1)", fill: "both" }).finished.then(land, land);
}

export const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

type Box = { left: number; top: number; width: number; height: number };
type Look = { box: Box; radius: string };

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
export function grow(from: Look, to: Look, pictures: string[], real: HTMLElement, host: HTMLElement = document.body) {
  if (calm() || !from.box.width || !to.box.width) return;
  const copy = document.createElement("div");
  copy.setAttribute("aria-hidden", "true");
  copy.className = "flying-photo";
  copy.style.backgroundImage = pictures.map((url) => `url(${JSON.stringify(url)})`).join(", ");
  const frame = ({ box, radius }: Look) => ({ left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px`, borderRadius: radius });
  host.append(copy);
  real.style.visibility = "hidden";
  const land = () => { copy.remove(); real.style.visibility = ""; };
  copy.animate([frame(from), frame(to)], { duration: 480, easing: "cubic-bezier(.3, 0, .1, 1)", fill: "both" }).finished.then(land, land);
}

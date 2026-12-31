export const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

type Box = { left: number; top: number; width: number; height: number };

/** The box a picture fills when all of it must fit inside another box. */
export function fitInside(outer: Box, ratio: number): Box {
  const width = Math.min(outer.width, outer.height * ratio);
  const height = width / ratio;
  return { left: outer.left + (outer.width - width) / 2, top: outer.top + (outer.height - height) / 2, width, height };
}

type Flight = { /** What the copy flies in. Its own layers decide what it passes under. */ host?: HTMLElement; /** The shade that lies on the photo at its bigger size. It comes and goes on the way. */ veil?: Element | null; /** Appears over what it replaces. */ faint?: boolean; /** Flies over an open dialog too. */ above?: boolean };

/**
 * Makes a picture seem to travel from one place to another. A copy flies over
 * the page while the real one, already in its new place, stays hidden. The copy
 * has the bigger of the two sizes from the start and is only moved, scaled and
 * cropped, because a browser can do that without laying out the page again.
 */
export function grow(from: Box, to: Box, pictures: string[], real: HTMLElement, { host = document.body, veil, faint = false, above = false }: Flight = {}) {
  if (calm() || !from.width || !to.width) return;
  const big = from.width * from.height > to.width * to.height ? from : to;
  const copy = document.createElement("div");
  copy.setAttribute("aria-hidden", "true");
  copy.className = "flying-photo";
  copy.style.cssText = `left:${big.left}px;top:${big.top}px;width:${big.width}px;height:${big.height}px`;
  // The last picture is the one already on the page. A sharper one covers it once all of it is there.
  const [sharp, ready = sharp] = [pictures[0]!, pictures.at(-1)];
  copy.style.backgroundImage = `url(${JSON.stringify(ready)})`;
  if (sharp !== ready) {
    const layer = document.createElement("div");
    layer.className = "sharp";
    const photo = new Image();
    photo.src = sharp;
    const loaded = photo.complete;
    void photo.decode().then(() => {
      layer.style.backgroundImage = `url(${JSON.stringify(sharp)})`;
      copy.prepend(layer);
      if (!loaded) layer.animate({ opacity: [0, 1] }, 200);
    }, () => {});
  }
  const frame = (box: Box) => {
    const scale = Math.max(box.width / big.width, box.height / big.height);
    const x = box.left + box.width / 2 - big.left - big.width / 2;
    const y = box.top + box.height / 2 - big.top - big.height / 2;
    return { transform: `translate(${x}px, ${y}px) scale(${scale})`, clipPath: `inset(${(big.height - box.height / scale) / 2}px ${(big.width - box.width / scale) / 2}px)` };
  };
  const time = { duration: 620, easing: "cubic-bezier(.3, .1, .1, 1)", fill: "both" } as const;
  if (veil) {
    const shade = veil.cloneNode() as HTMLElement;
    shade.style.animation = "none";
    copy.append(shade);
    shade.animate({ opacity: big === to ? [0, 1] : [1, 0] }, time);
  }
  host.append(copy);
  if (above) { copy.popover = "manual"; copy.showPopover(); }
  real.style.visibility = "hidden";
  if (faint) copy.animate({ opacity: [0, 1] }, 140);
  // It stays until the real photo is ready to be drawn, then fades into it.
  const drawn = () => (real instanceof HTMLImageElement ? Promise.race([real.decode().catch(() => {}), new Promise((resolve) => setTimeout(resolve, 2500))]) : undefined);
  const gone = () => copy.remove();
  const land = () => { real.style.visibility = ""; copy.animate({ opacity: [1, 0] }, { duration: 200, fill: "both" }).finished.then(gone, gone); };
  copy.animate([frame(from), frame(to)], time).finished.then(drawn).then(land, land);
}

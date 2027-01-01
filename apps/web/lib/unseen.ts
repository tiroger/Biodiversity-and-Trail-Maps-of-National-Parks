import { type RefObject, useLayoutEffect } from "react";

/**
 * While one page changes into the next, the browser draws all of the new one,
 * also what lies far below the screen. This leaves that part out until the
 * change is over, or until someone scrolls towards it.
 */
export function useUnseen(part: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const below = part.current!;
    const { top, height } = below.getBoundingClientRect();
    if (top < innerHeight) return;
    const seen = () => { below.style.removeProperty("content-visibility"); below.style.removeProperty("contain-intrinsic-height"); stop.abort(); clearTimeout(later); };
    const stop = new AbortController();
    const later = setTimeout(seen, 1000);
    for (const sign of ["scroll", "wheel", "touchstart", "keydown"]) addEventListener(sign, seen, { passive: true, signal: stop.signal });
    below.style.setProperty("contain-intrinsic-height", `${height}px`);
    below.style.setProperty("content-visibility", "hidden");
    return seen;
  }, [part]);
}

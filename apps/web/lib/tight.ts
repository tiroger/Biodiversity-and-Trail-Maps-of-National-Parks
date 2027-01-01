import { type RefObject, useLayoutEffect } from "react";

/** The name that was measured last, and how many lines it took. */
let last = { name: "", lines: 0 };

/**
 * Makes a heading's box exactly as wide as its longest line. A park's name can
 * then travel from one page to the other as one thing that grows, because both
 * boxes hold nothing but the name.
 * If it breaks into other lines there, the two fade into each other instead.
 */
export function useTight(heading: RefObject<HTMLElement | null>, text: string) {
  useLayoutEffect(() => {
    const box = heading.current;
    if (!box) return;
    const fit = () => {
      box.style.removeProperty("width");
      const range = document.createRange();
      range.selectNodeContents(box);
      const lines = new Set([...range.getClientRects()].map(({ top }) => Math.round(top))).size;
      const name = box.textContent;
      document.documentElement.toggleAttribute("data-other-lines", last.name === name && last.lines !== lines);
      last = { name, lines };
      box.style.setProperty("width", `${Math.ceil(range.getBoundingClientRect().width) + 1}px`);
    };
    fit();
    void document.fonts.ready.then(() => box.isConnected && fit());
    addEventListener("resize", fit);
    return () => removeEventListener("resize", fit);
  }, [heading, text]);
}

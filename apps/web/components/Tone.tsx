import type { CSSProperties } from "react";

export type SiteColor = { hue: number; tone: number };

/** While this is on the page, the whole site takes on one park's colour. */
export function Tone({ color }: { color: SiteColor | null }) {
  return color && <style>{`:root{--hue:${color.hue};--tone:${color.tone}}`}</style>;
}

/** The shade under the words on a photo, in that photo's own colour. */
export const shade = (color: SiteColor | null) => (color ? { "--shade": `oklch(.2 ${color.tone} ${color.hue} / .88)`, background: `oklch(.3 ${color.tone} ${color.hue})` } : {}) as CSSProperties;

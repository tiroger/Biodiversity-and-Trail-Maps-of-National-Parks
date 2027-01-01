"use client";

import { useLayoutEffect, useState } from "react";

import { type SiteColor, Tone } from "./Tone";

/** The site's own colour, as in globals.css. */
const PLAIN: SiteColor = { hue: 262, tone: .055 };

/**
 * A Tone that can change while the page is open. Another style sheet would make
 * Safari go through every style on the page again. Two numbers do not.
 */
export function PageTone({ color }: { color: SiteColor | null }) {
  const [first] = useState(color);
  useLayoutEffect(() => {
    const now = color ?? (first && PLAIN);
    if (!now) return;
    const { style } = document.documentElement;
    style.setProperty("--hue", `${now.hue}`);
    style.setProperty("--tone", `${now.tone}`);
    return () => { style.removeProperty("--hue"); style.removeProperty("--tone"); };
  }, [color, first]);
  return <Tone color={first} />;
}

"use client";

import { useState } from "react";

import { calm } from "@/lib/grow";

/** A photo that changes. The last one stays until the next has loaded and faded in over it. */
export function SwapPhoto({ src, alt }: { src: string; alt: string }) {
  const [under, setUnder] = useState(src);
  return [...new Set([under, src])].map((url) => (
    <img key={url} src={url} alt={url === src ? alt : ""} className={url === under ? undefined : "covering"}
      onLoad={(event) => { if (url === under) return; if (calm()) setUnder(url); else event.currentTarget.classList.add("in"); }}
      onTransitionEnd={() => setUnder(url)} />
  ));
}

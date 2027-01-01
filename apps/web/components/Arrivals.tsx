"use client";

import { useLayoutEffect } from "react";

/**
 * Runs before anything is drawn. It notes when each photo has loaded, so one
 * that is still on its way can wait out of sight and never shows half drawn.
 * Without scripts, photos simply show as they come. It also keeps the space
 * the explorers took last time, so the page does not move when they appear,
 * and gives each page change the other set of animations. See motion.css.
 */
export const ROW = "park-journal-row";
export const NOTE_ARRIVALS = `(d=>{d.documentElement.dataset.arrivals="";const f=({target:t})=>{if(t.tagName==="IMG")t.dataset.here??=""};d.addEventListener("load",f,true);d.addEventListener("error",f,true);try{const[p,w,h]=(localStorage.getItem("${ROW}")||"").split(" ");if(h&&+p===innerWidth){const s=d.documentElement;s.style.setProperty("--row-wide",w+"px");s.style.setProperty("--row-tall",h+"px");s.dataset.row=""}}catch{}const v=d.startViewTransition;if(v)d.startViewTransition=(...a)=>{d.documentElement.toggleAttribute("data-turn");return v.apply(d,a)}})(document)`;

/** The photos that were on the screen before. Safari loads them again for a new page, though it has them all. */
const seen = new Set<string>();
const note = ({ target }: Event) => { if (target instanceof HTMLImageElement && target.naturalWidth) seen.add(target.src); };

/** Photos the browser still has from before are there from the first moment, so nothing fades in again on the way back, and no page change has to move dozens of fades along. */
export function Arrivals() {
  useLayoutEffect(() => {
    document.addEventListener("load", note, true);
    for (const photo of document.querySelectorAll<HTMLImageElement>("img.arrives")) {
      if (photo.complete && photo.naturalWidth) seen.add(photo.src);
      if (photo.complete || seen.has(photo.src)) photo.dataset.here = "still";
    }
  }, []);
  return null;
}

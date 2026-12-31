"use client";

import { useLayoutEffect } from "react";

/**
 * Runs before anything is drawn. It notes when each photo has loaded, so one
 * that is still on its way can wait out of sight and never shows half drawn.
 * Without scripts, photos simply show as they come.
 */
export const NOTE_ARRIVALS = `(d=>{d.documentElement.dataset.arrivals="";const f=({target:t})=>{if(t.tagName==="IMG")t.dataset.here=""};d.addEventListener("load",f,true);d.addEventListener("error",f,true)})(document)`;

/** Photos the browser still has from before are there from the first moment, so nothing fades in again on the way back. */
export function Arrivals() {
  useLayoutEffect(() => { for (const photo of document.querySelectorAll<HTMLImageElement>("img.arrives")) if (photo.complete) photo.dataset.here = ""; }, []);
  return null;
}

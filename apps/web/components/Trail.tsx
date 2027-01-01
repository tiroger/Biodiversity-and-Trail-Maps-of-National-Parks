"use client";

import { useEffect, useId, useState } from "react";

import { FRAME } from "@/lib/settle";

/** Each trail is walked once, and is simply there when the map is seen again. */
const walked = new Set<string>();

/** Breadcrumbs from park to park, in the order the family went. Give it its path as the key, so a new visit is walked again. */
export function Trail({ path, className = "" }: { path: string; className?: string }) {
  const id = useId();
  const [walking, setWalking] = useState(!walked.has(path));
  useEffect(() => { walked.add(path); }, [path]);
  // Whoever goes on before the end sees all of it at once, so nothing else has to share the screen with the walk.
  useEffect(() => {
    if (!walking) return;
    const arrive = () => setWalking(false);
    document.addEventListener("pointerdown", arrive);
    document.addEventListener("keydown", arrive);
    return () => { document.removeEventListener("pointerdown", arrive); document.removeEventListener("keydown", arrive); };
  }, [walking]);
  return (
    <g className={`trail ${walking ? "walking" : ""} ${className}`}>
      {walking && <mask id={id} maskUnits="userSpaceOnUse" x={0} y={0} width={FRAME.width} height={FRAME.height}><path className="walk" d={path} pathLength={1} onAnimationEnd={() => setWalking(false)} /></mask>}
      <g mask={walking ? `url(#${id})` : undefined}><path className="crumb-edge" d={path} /><path className="crumbs" d={path} /></g>
    </g>
  );
}

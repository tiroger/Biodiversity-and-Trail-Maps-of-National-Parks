"use client";

import { type ReactNode, useState } from "react";

/** Opens and closes by height, so what lies below slides and does not jump. The contents stay until it has closed. */
export function Fold({ open, className = "", children }: { open: boolean; className?: string; children: ReactNode }) {
  const [kept, setKept] = useState<ReactNode>(open ? children : null);
  if (open && kept !== children) setKept(children);
  return (
    <div className={`fold ${open ? "open" : ""} ${className}`} inert={!open} onTransitionEnd={(event) => { if (!open && event.target === event.currentTarget) setKept(null); }}>
      <div>{open ? children : kept}</div>
    </div>
  );
}

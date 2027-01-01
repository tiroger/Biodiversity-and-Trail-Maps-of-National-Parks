"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type CSSProperties, useEffect, useRef } from "react";

import { shortName } from "@/lib/format";
import { speciesIn } from "@/lib/species";

type Props = { parks: { id: string; name: string; species: number }[]; near: string | null; onNear: (id: string | null) => void };

/** Every park. The one that is pointed at shines in the great tree; on a phone, the one that is scrolled to. */
export function ParkList({ parks, near, onNear }: Props) {
  const router = useRouter();
  const list = useRef<HTMLUListElement>(null);
  const wait = useRef(0);
  const scrolled = useRef(onNear);
  useEffect(() => { scrolled.current = onNear; });
  useEffect(() => {
    const narrow = matchMedia("(max-width: 64rem)");
    const hovers = matchMedia("(hover: hover)");
    const follow = () => {
      // The page can still scroll for a moment after the list has gone.
      if (!list.current || !narrow.matches || hovers.matches) return;
      const box = list.current.getBoundingClientRect();
      const top = document.querySelector(".stage")!.getBoundingClientRect().bottom;
      // A third of the way down the part of the list that can be seen.
      const row = Math.floor((top + (innerHeight - top) * 0.33 - box.top) / (list.current.firstElementChild as HTMLElement).offsetHeight);
      scrolled.current(scrollY < 12 ? null : list.current.children[Math.max(0, Math.min(list.current.childElementCount - 1, row))]!.getAttribute("data-park"));
    };
    addEventListener("scroll", follow, { passive: true });
    return () => { removeEventListener("scroll", follow); clearTimeout(wait.current); };
  }, []);

  /** Its own tree is fetched once the pointer rests on it, not for every name it passes. */
  const point = (id: string) => {
    onNear(id);
    clearTimeout(wait.current);
    wait.current = window.setTimeout(() => { router.prefetch(`/life/${id}`); void speciesIn(id).catch(() => {}); }, 120);
  };
  const leave = () => { clearTimeout(wait.current); onNear(null); };
  const rows = Math.ceil(parks.length / 2);
  return (
    <ul className="park-list" ref={list} aria-label="Parks" style={{ "--rows": rows } as CSSProperties}>
      {parks.toSorted((a, b) => shortName(a.name).localeCompare(shortName(b.name))).map(({ id, name, species }, i) => (
        <li key={id} data-park={id} className={i < rows ? undefined : "second"}>
          <Link href={`/life/${id}`} prefetch={false} scroll={false} className={near === id ? "on" : undefined}
            onPointerMove={(event) => { if (near !== id && event.pointerType === "mouse" && (event.movementX || event.movementY)) point(id); /* Not when the list appears under a mouse that is still. */ }} onPointerLeave={(event) => { if (event.pointerType === "mouse") leave(); }}
            onFocus={() => point(id)} onBlur={leave} onClick={() => point(id)}>
            <span>{shortName(name)}</span><span className="count">{species.toLocaleString("en-US")}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

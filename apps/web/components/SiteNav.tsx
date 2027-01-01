"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef } from "react";

import { arrived, choosePark, useChosenPark, wayTo } from "@/lib/chosen";
import { greatTree } from "@/lib/great-tree";
import { speciesIn } from "@/lib/species";

const LINKS = [{ page: "/", label: "Parks", of: /^\/($|parks)/ }, { page: "/camp", label: "Camp", of: /^\/camp/ }, { page: "/life", label: "Tree of life", of: /^\/life/ }, { page: "/album", label: "Album", of: /^\/album/ }, { page: "/badges", label: "Badges", of: /^\/badges/ }] as const;

export function SiteNav({ treeless }: { /** Parks without a species list. */ treeless: string[] }) {
  const path = usePathname();
  const park = useChosenPark();
  const row = useRef<HTMLElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const spot = LINKS.findIndex(({ of }) => of.test(path));
  // One line that slides from link to link.
  useLayoutEffect(() => {
    const on = row.current!.querySelectorAll<HTMLElement>("a")[spot];
    const place = () => Object.assign(bar.current!.style, on ? { width: `${on.offsetWidth}px`, translate: `${on.offsetLeft}px ${on.offsetTop + on.offsetHeight}px`, opacity: "1" } : { opacity: "0" });
    place();
    row.current!.dataset.bar = "";
    const watcher = new ResizeObserver(place);
    watcher.observe(row.current!);
    return () => watcher.disconnect();
  }, [spot]);

  useEffect(arrived, []);
  /** Once it is here, the tree grows while the page is still changing. */
  const treeAhead = () => { void (park && !treeless.includes(park) ? speciesIn(park) : greatTree()).catch(() => {}); };
  const ahead = useRef(treeAhead);
  useEffect(() => { ahead.current = treeAhead; });
  useEffect(() => { const later = setTimeout(() => (window.requestIdleCallback ?? setTimeout)(() => ahead.current()), 1200); return () => clearTimeout(later); }, [park]);
  return (
    <nav aria-label="Site" ref={row}>
      <span ref={bar} className="nav-bar" aria-hidden="true" />
      {LINKS.map(({ page, label, of }) => (
        <Link key={page} href={wayTo(page, park, of.test(path), treeless)} aria-current={of.test(path) ? "page" : undefined}
          onPointerEnter={page === "/life" ? treeAhead : undefined} onFocus={page === "/life" ? treeAhead : undefined}
          onClick={(event) => { if (path === page && !event.metaKey && !event.ctrlKey && !event.shiftKey) choosePark(null); }}>{label}</Link>
      ))}
    </nav>
  );
}

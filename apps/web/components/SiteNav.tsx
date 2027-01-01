"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { choosePark, useChosenPark, wayTo } from "@/lib/chosen";

const LINKS = [{ page: "/", label: "Parks", of: /^\/($|parks)/ }, { page: "/life", label: "Tree of life", of: /^\/life/ }, { page: "/album", label: "Album", of: /^\/album/ }, { page: "/badges", label: "Badges", of: /^\/badges/ }] as const;

export function SiteNav({ treeless }: { /** Parks without a species list. */ treeless: string[] }) {
  const path = usePathname();
  const park = useChosenPark();
  return (
    <nav aria-label="Site">
      {LINKS.map(({ page, label, of }) => (
        <Link key={page} href={wayTo(page, park, of.test(path), treeless)} aria-current={of.test(path) ? "page" : undefined}
          onClick={(event) => { if (path === page && !event.metaKey && !event.ctrlKey && !event.shiftKey) choosePark(null); }}>{label}</Link>
      ))}
    </nav>
  );
}

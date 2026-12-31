"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { speciesIn } from "@/lib/species";

const LINKS = [{ href: "/", label: "Parks", of: /^\/($|parks)/ }, { href: "/life/yell", label: "Tree of life", of: /^\/life/ }, { href: "/album", label: "Album", of: /^\/album/ }, { href: "/badges", label: "Badges", of: /^\/badges/ }];

export function SiteNav() {
  const path = usePathname();
  return <nav aria-label="Site">{LINKS.map(({ href, label, of }) => <Link key={href} href={href} onPointerEnter={() => { if (href.startsWith("/life/")) void speciesIn(href.slice(6)).catch(() => {}); /* The tree can start to grow as soon as the page is there. */ }} aria-current={of.test(path) ? "page" : undefined}>{label}</Link>)}</nav>;
}

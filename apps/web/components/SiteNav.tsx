"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [{ href: "/", label: "Parks", of: /^\/($|parks)/ }, { href: "/life/yell", label: "Tree of life", of: /^\/life/ }, { href: "/badges", label: "Badges", of: /^\/badges/ }];

export function SiteNav() {
  const path = usePathname();
  return <nav aria-label="Site">{LINKS.map(({ href, label, of }) => <Link key={href} href={href} aria-current={of.test(path) ? "page" : undefined}>{label}</Link>)}</nav>;
}

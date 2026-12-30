import "@fontsource/atkinson-hyperlegible/400.css";
import "@fontsource/atkinson-hyperlegible/400-italic.css";
import "@fontsource/atkinson-hyperlegible/700.css";
import "@fontsource/londrina-solid/400.css";
import "@fontsource/londrina-solid/900.css";
import "./globals.css";

import type { Metadata, Viewport } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

import { Account, AccountLink } from "@/components/Account";
import { Awards } from "@/components/BadgeDialog";
import { Explorers } from "@/components/Explorers";
import { PhotoViewer } from "@/components/PhotoViewer";

export const metadata: Metadata = {
  title: { default: "Park Journal", template: "%s | Park Journal" },
  description: "Explore the 64 U.S. national parks, plan family trips, and collect the plants and animals you find.",
};
export const viewport: Viewport = { themeColor: "#0f3536", colorScheme: "dark" };

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a className="skip" href="#main">Skip to the page</a>
        <header className="site">
          <Link href="/" className="brand">Park Journal</Link>
          <nav aria-label="Site"><Link href="/">Parks</Link><Link href="/life/yell">Tree of life</Link><Link href="/badges">Badges</Link></nav>
          <Explorers />
          <AccountLink when="out" />
        </header>
        <main id="main">{children}</main>
        <footer className="site">
          <AccountLink when="in" />
          <p>A family project. Not run by the National Park Service. Park facts and photos: National Park Service. Species photos: Wikimedia Commons, credited beside each one. Always check with the park before you travel.</p>
        </footer>
        <Account />
        <PhotoViewer />
        <Awards />
      </body>
    </html>
  );
}

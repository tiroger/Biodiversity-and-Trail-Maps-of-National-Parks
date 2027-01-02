import "@fontsource-variable/atkinson-hyperlegible-next/index.css";
import "@fontsource-variable/atkinson-hyperlegible-next/wght-italic.css";
import "@fontsource-variable/archivo/wdth.css";
import "./globals.css";
import "./motion.css";
import "./ask.css";

import type { Metadata, Viewport } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { preload } from "react-dom";

import { Account, AccountLink } from "@/components/Account";
import { Ask, AskButton } from "@/components/Ask";
import { NOTE_ARRIVALS } from "@/components/Arrivals";
import { Awards } from "@/components/BadgeDialog";
import { Explorers } from "@/components/Explorers";
import { PhotoViewer } from "@/components/PhotoViewer";
import { SiteNav } from "@/components/SiteNav";
import { allParks, askTries, treeless } from "@/lib/facts";

export const metadata: Metadata = {
  title: { default: "Park Journal", template: "%s | Park Journal" },
  description: "Explore the 64 U.S. national parks, plan family trips, and collect the plants and animals you find.",
};
export const viewport: Viewport = { themeColor: "#14202c", colorScheme: "dark" };

// The two typefaces every page uses. Asked for first, they are there before the first words are drawn.
const TYPE = [
  new URL("../../../node_modules/@fontsource-variable/archivo/files/archivo-latin-wdth-normal.woff2", import.meta.url).href,
  new URL("../../../node_modules/@fontsource-variable/atkinson-hyperlegible-next/files/atkinson-hyperlegible-next-latin-wght-normal.woff2", import.meta.url).href,
];

export default function Layout({ children }: { children: ReactNode }) {
  for (const file of TYPE) preload(file, { as: "font", type: "font/woff2", crossOrigin: "anonymous" });
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <script dangerouslySetInnerHTML={{ __html: NOTE_ARRIVALS }} />
        <a className="skip" href="#main">Skip to the page</a>
        <header className="site">
          <Link href="/" className="brand">Park Journal</Link>
          <SiteNav treeless={treeless().map(({ id }) => id)} />
          <AskButton />
          <Explorers />
          <AccountLink when="out" />
        </header>
        <main id="main">{children}</main>
        <Ask tries={askTries()} parks={allParks().map(({ id, name }) => ({ id, name }))} />
        <footer className="site">
          <AccountLink when="in" />
          <p>A family project. Not run by the National Park Service. Park facts and photos: National Park Service. Species photos: Wikimedia Commons. Campsites: Recreation.gov. Always check with the park before you travel.</p>
        </footer>
        <Account />
        <PhotoViewer />
        <Awards />
      </body>
    </html>
  );
}

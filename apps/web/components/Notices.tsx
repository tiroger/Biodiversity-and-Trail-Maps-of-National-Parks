"use client";

import type { LiveNotices, Notice } from "@parks/core/notices";
import { useEffect, useState } from "react";

import { dayName, momentName, webLink } from "@/lib/format";

const FIRST = 3;
type Props = { code: string; notices: Notice[]; checkedOn: string | null; site: string | null };

/** A park's notices. The page brings the ones it was built with, and newer ones take their place as soon as they arrive. */
export function Notices({ code, notices: built, checkedOn, site }: Props) {
  const [live, setLive] = useState<{ notices: Notice[]; checkedAt: string } | null>(null);
  useEffect(() => {
    const stop = new AbortController();
    const load = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const response = await fetch("/live/notices.json", { signal: stop.signal });
        const { checked_at, parks } = await response.json() as LiveNotices;
        const notices = parks[code];
        // After a rebuild the page itself can be newer than a check that has stopped working.
        if (response.ok && notices && checked_at.slice(0, 10) >= (checkedOn ?? "")) setLive({ notices, checkedAt: checked_at });
      } catch { /* The notices the page was built with stay, with their date. */ }
    };
    void load();
    document.addEventListener("visibilitychange", load);
    return () => { stop.abort(); document.removeEventListener("visibilitychange", load); };
  }, [code, checkedOn]);

  const notices = live?.notices ?? built;
  if (!live && !built.length) return null;
  const item = (notice: Notice) => {
    const link = webLink(notice.url);
    return <li key={notice.alert_id}><strong>{notice.category}: {notice.title}</strong><p>{notice.description} {link && <a href={link} target="_blank" rel="noreferrer">Read more</a>}</p></li>;
  };
  const checked = live ? momentName(live.checkedAt) : checkedOn && `on ${dayName(checkedOn)}`;
  return (
    <section className="alerts band" aria-labelledby="alerts">
      <h2 id="alerts">Before you go</h2>
      <div>
      {notices.length ? <ul>{notices.slice(0, FIRST).map(item)}</ul> : <p>This park has no notices right now.</p>}
      {notices.length > FIRST && <details><summary>{notices.length - FIRST} more notice{notices.length - FIRST === 1 ? "" : "s"}</summary><ul>{notices.slice(FIRST).map(item)}</ul></details>}
      <p className="soft">{checked && `Checked ${checked}. `}{site && <a href={site} target="_blank" rel="noreferrer">See the park&rsquo;s own page</a>}</p>
      </div>
    </section>
  );
}

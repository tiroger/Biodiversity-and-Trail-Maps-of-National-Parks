"use client";

import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";

import { calm, fitInside, grow } from "@/lib/grow";
import { useJournal } from "@/lib/journal";
import { afterLeaving } from "@/lib/leaving";
import { hush, say } from "@/lib/speak";

export type Shot = { small: string; large: string; caption: string; /** Left out for the family's own photos. */ credit?: string; /** Where a licence asks us to link to. */ page?: string };
type Opened = { shots: Shot[]; first: number; from: Element | null };

let show: ((opened: Opened) => void) | null = null;
/** Opens photos full screen. With `from`, the photo grows out of that element. */
export const openPhotos = (shots: Shot[], first: number, from: Element | null = null) => show?.({ shots, first, from });

export function PhotoButton({ shots, first, className = "", children }: { shots: Shot[]; first: number; className?: string; children: ReactNode }) {
  return (
    <button type="button" className={`photo-button ${className}`} aria-haspopup="dialog" title="See it full screen"
      onClick={(event) => openPhotos(shots, first, event.currentTarget.querySelector("img, svg"))}>{children}</button>
  );
}

/** Sits in the layout, so any page can open it. */
export function PhotoViewer() {
  const [opened, setOpened] = useState<Opened | null>(null);
  useEffect(() => { show = setOpened; return () => { show = null; }; }, []);
  return opened && <Viewer {...opened} onClose={() => setOpened(null)} />;
}

function Viewer({ shots, first, from, onClose }: Opened & { onClose: () => void }) {
  const { person } = useJournal();
  const dialog = useRef<HTMLDialogElement>(null);
  const strip = useRef<HTMLOListElement>(null);
  const [at, setAt] = useState(first);
  const shot = shots[at]!;

  useLayoutEffect(() => {
    if (dialog.current!.open) return;
    dialog.current!.showModal();
    const slide = strip.current!.children[first] as HTMLElement;
    strip.current!.scrollLeft = slide.offsetLeft;
    if (!from) return;
    const picture = from instanceof HTMLImageElement ? from : null;
    const start = from.getBoundingClientRect();
    const ratio = picture?.naturalWidth ? picture.naturalWidth / picture.naturalHeight : start.width / start.height;
    grow(start, fitInside(slide.getBoundingClientRect(), ratio), [shots[first]!.small], slide.firstElementChild as HTMLElement, { host: dialog.current! });
  }, [shots, first, from]);

  /** The photo goes back to where it came from, if that is still the one on show. */
  function leave() {
    hush();
    const slide = strip.current!.children[at]?.querySelector("img");
    if (slide && at === first && from instanceof HTMLElement && from.isConnected) {
      grow(fitInside(slide.getBoundingClientRect(), slide.naturalWidth / slide.naturalHeight || 1), from.getBoundingClientRect(), [slide.currentSrc], from, { above: true });
    }
    afterLeaving(dialog.current!, onClose);
  }
  const aloud = person?.read_aloud;
  useEffect(() => { if (aloud) say(shot.caption); }, [aloud, shot]);

  function go(step: number) {
    const slide = strip.current!.children[at + step] as HTMLElement | undefined;
    if (slide) strip.current!.scrollTo({ left: slide.offsetLeft, behavior: calm() ? "auto" : "smooth" });
  }
  return (
    <dialog ref={dialog} id="photo-viewer" aria-label="Photos" onClose={leave}
      onKeyDown={(event) => {
        const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
        if (step) { event.preventDefault(); go(step); }
      }}>
      <ol ref={strip} tabIndex={-1} onScroll={(event) => {
        const { scrollLeft, clientWidth } = event.currentTarget;
        setAt(Math.max(0, Math.min(shots.length - 1, Math.round(scrollLeft / clientWidth))));
      }}>
        {shots.map((entry, i) => <li key={entry.large} aria-hidden={i !== at}>{Math.abs(i - at) < 2 && <Slide shot={entry} />}</li>)}
      </ol>
      <button type="button" className="arrow close" aria-label="Close" onClick={() => dialog.current!.close()}><Arrow path="M7 7L17 17M17 7L7 17" /></button>
      {shots.length > 1 && <>
        <button type="button" className="arrow before" aria-label="Photo before" disabled={at === 0} onClick={() => go(-1)}><Arrow path="M15 5L8 12L15 19" /></button>
        <button type="button" className="arrow after" aria-label="Next photo" disabled={at === shots.length - 1} onClick={() => go(1)}><Arrow path="M9 5L16 12L9 19" /></button>
      </>}
      <div className="caption">
        <p aria-live="polite">{shot.caption}</p>
        <small className="credit">{shot.page ? <a href={shot.page} target="_blank" rel="noreferrer">{shot.credit}</a> : shot.credit}{shots.length > 1 && <span className="which">{at + 1} of {shots.length}</span>}</small>
      </div>
    </dialog>
  );
}

const Arrow = ({ path }: { path: string }) => <svg viewBox="0 0 24 24" aria-hidden="true"><path d={path} /></svg>;

/** The small photo shows at once, and the large one covers it when it arrives. */
function Slide({ shot }: { shot: Shot }) {
  const [large, setLarge] = useState(true);
  return (
    <div className="slide">
      <img src={shot.small} alt={large ? "" : shot.caption} />
      {large && <img className="covering" src={shot.large} alt={shot.caption} onLoad={(event) => event.currentTarget.classList.add("in")} onError={() => setLarge(false)} />}
    </div>
  );
}

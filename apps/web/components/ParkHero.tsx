"use client";

import { type CSSProperties, type ReactNode, useLayoutEffect, useRef, ViewTransition } from "react";

import { closingIn, type Shape } from "@/lib/closing-in";
import { PLACES } from "@/lib/ahead";
import { parkPhoto, parkPhotos } from "@/lib/format";
import { calm } from "@/lib/grow";
import { useTight } from "@/lib/tight";
import { LetGo } from "./LetGo";
import { PhotoButton, type Shot } from "./PhotoViewer";

type Props = { id: string; name: string; photo: { url: string; alt: string; credit: string }; shots: Shot[]; shape: Shape | null; children: ReactNode };

/** The park's photo fills the screen. Scrolling closes it in to the park's real shape. */
export function ParkHero({ id, name, photo, shots, shape, children }: Props) {
  const track = useRef<HTMLElement>(null);
  const screen = useRef<HTMLDivElement>(null);
  const picture = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const words = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  useTight(title, name);

  useLayoutEffect(() => {
    if (!shape) return;
    const outline = new Path2D(shape.path);
    const ctx = canvas.current!.getContext("2d")!;
    let waiting = 0;

    function draw() {
      waiting = 0;
      const box = track.current!.getBoundingClientRect();
      const { clientWidth: w, clientHeight: h } = screen.current!;
      if (box.bottom < -50) return;
      const far = box.height - h;
      // It arrives a little before the page moves on, so there is a moment to look.
      const t = calm() || far < 10 ? 1 : Math.max(0, Math.min(1, -box.top / (far * 0.88)));
      const pen = Math.min(devicePixelRatio || 1, 2);
      const sheet = canvas.current!;
      if (sheet.width !== Math.round(w * pen) || sheet.height !== Math.round(h * pen)) { sheet.width = Math.round(w * pen); sheet.height = Math.round(h * pen); }
      ctx.setTransform(pen, 0, 0, pen, 0, 0);
      ctx.clearRect(0, 0, w, h);
      screen.current!.style.setProperty("--closed", String(t));
      if (!t) { picture.current!.style.transform = ""; return; }

      const edge = Math.max(16, w * 0.026);
      const above = words.current!.offsetTop;
      const home = w > 900 ? { x: w * 0.51, y: 92, w: w * 0.49 - edge, h: h - 92 - 56 } : { x: edge, y: 108, w: w - 2 * edge, h: Math.max(120, above - 108 - 20) };
      const { scale, x, y, photo: at } = closingIn(shape!, { w, h }, home, t);
      picture.current!.style.transform = `translate(${at.x}px, ${at.y}px) scale(${at.scale})`;
      const place = new DOMMatrix([scale, 0, 0, scale, x, y]);
      const cover = new Path2D();
      cover.rect(-1, -1, w + 2, h + 2);
      cover.addPath(outline, place);
      const colors = getComputedStyle(sheet);
      ctx.fillStyle = colors.getPropertyValue("--ground");
      ctx.fill(cover, "evenodd");
      const line = new Path2D();
      line.addPath(outline, place);
      ctx.globalAlpha = Math.max(0, (t - 0.7) / 0.3);
      ctx.lineWidth = 3;
      ctx.lineJoin = "round";
      ctx.strokeStyle = colors.getPropertyValue("--lift");
      ctx.stroke(line);
      ctx.globalAlpha = 1;
    }
    const ask = () => { waiting ||= requestAnimationFrame(draw); };
    draw();
    const watcher = new ResizeObserver(ask);
    watcher.observe(screen.current!);
    watcher.observe(words.current!);
    addEventListener("scroll", ask, { passive: true });
    // The page's colour takes a moment to flow in from the last page.
    document.documentElement.addEventListener("transitionrun", ask);
    document.documentElement.addEventListener("transitionend", ask);
    return () => {
      cancelAnimationFrame(waiting);
      watcher.disconnect();
      removeEventListener("scroll", ask);
      document.documentElement.removeEventListener("transitionrun", ask);
      document.documentElement.removeEventListener("transitionend", ask);
    };
  }, [shape]);

  const parts = name.split(/[\s-]/);
  const longest = Math.max(...parts.map((word) => word.length));
  let [lines, line] = [1, 0];
  for (const { length } of parts) { if (line && line + 1 + length > longest) { lines++; line = length; } else line += length + (line ? 1 : 0); }
  return (
    <header ref={track} className={`hero over${shape ? " closes" : ""}`} style={{ "--long": longest, "--lines": lines } as CSSProperties}>
      <div ref={screen} className="screen">
        <div ref={picture} className="picture">
          <ViewTransition name={`park-photo-${id}`} share="travel widens of-park" default="none">
            <PhotoButton shots={shots} first={0}>
              {/* The front page has already loaded the smaller one, so it is there while the photo travels. */}
              <img src={parkPhoto(photo.url, 1200)} srcSet={parkPhotos(photo.url)} sizes={PLACES.page} alt={photo.alt} fetchPriority="high" style={{ backgroundImage: `url(${JSON.stringify(parkPhoto(photo.url, 800))})` }} />
            </PhotoButton>
          </ViewTransition>
        </div>
        <ViewTransition name={`park-shade-${id}`} share="travel-shade" default="none"><div className="scrim" /></ViewTransition>
        <canvas ref={canvas} aria-hidden="true" />
        <div ref={words} className="hero-words">
          <div className="words-shade" />
          <ViewTransition name={`park-name-${id}`} share="travel-words" default="none"><h1 ref={title} className="title">{name}</h1></ViewTransition>
          <div className="intro">{children}</div>
        </div>
        <LetGo park={id} />
        <p className="credit">{shape && <span className="real">The park&rsquo;s real shape{shape.trimmed && ", without its small far-off pieces"}. </span>}{photo.credit}</p>
      </div>
    </header>
  );
}

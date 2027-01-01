"use client";

import type { LifeSpecies } from "@parks/core/life";
import { type CSSProperties, useEffect, useRef, useState } from "react";

import { hear, hush } from "@/lib/speak";

/** An animal's voice: low notes at the bottom, high ones at the top, and the brighter the louder. It fills in as it plays. */
export function Voice({ sound, onPlay }: { sound: NonNullable<LifeSpecies["sound"]>; onPlay: (at: () => number | null) => void }) {
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const audio = useRef<HTMLAudioElement>(null);
  const played = useRef<HTMLSpanElement>(null);
  const at = useRef<() => number | null>(() => null);
  useEffect(() => () => { if (at.current() !== null) hush(); }, []);

  function play() {
    if (playing) return hush();
    const where = (at.current = hear(audio.current!, (wrong) => { setPlaying(false); setFailed(wrong); }));
    setPlaying(true);
    const fill = () => {
      const now = where();
      if (now === null || !played.current) return;
      played.current.style.clipPath = `inset(0 ${100 - (100 * now) / sound.seconds}% 0 0)`;
      requestAnimationFrame(fill);
    };
    fill();
    onPlay(where);
  }
  return (
    <div className="voice">
      <button type="button" aria-pressed={playing} style={{ "--print": `url("/sounds/${sound.name}.png")` } as CSSProperties} onClick={play}>
        <span className="voiceprint" /><span ref={played} className="played"><span className="voiceprint" /></span>
        <span className="hear"><svg viewBox="0 0 24 24" aria-hidden="true">{playing ? <path d="M5 5h14v14H5z" /> : <path d="M6 3l15 9-15 9z" />}</svg>{playing ? "Stop" : `Hear it${sound.verb ? ` ${sound.verb}` : ""}`}</span>
      </button>
      <audio ref={audio} src={`/sounds/${sound.name}.mp3`} preload="auto" />
      <p role="status">{failed ? "The sound did not load. Check your connection and try again." : ""}</p>
      <p>Only play it at home. In a park, it would fool the animals.</p>
      <small className="credit">Sound: <a href={sound.page} target="_blank" rel="noreferrer">{sound.credit.replace(/^NPS ?\/ ?/, "NPS / ")}</a></small>
    </div>
  );
}

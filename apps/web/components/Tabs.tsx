"use client";

import { useLayoutEffect, useRef } from "react";

type Props<T extends string> = { label: string; options: { id: T; label: string }[]; value: T; onChange: (value: T) => void };

/** A few choices with one bar that slides to the chosen one. */
export function Tabs<T extends string>({ label, options, value, onChange }: Props<T>) {
  const bar = useRef<HTMLSpanElement>(null);
  const row = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const place = () => {
      const on = row.current!.querySelector<HTMLElement>('[aria-pressed="true"]')!;
      bar.current!.style.width = `${on.offsetWidth}px`;
      bar.current!.style.transform = `translateX(${on.offsetLeft}px)`;
    };
    place();
    const watcher = new ResizeObserver(place); // Letters change width when the font arrives.
    watcher.observe(row.current!);
    return () => watcher.disconnect();
  }, [value]);
  return (
    <div className="tabs" role="group" aria-label={label} ref={row}>
      <span ref={bar} className="tab-bar" aria-hidden="true" />
      {options.map((option) => <button key={option.id} type="button" className="tab" aria-pressed={value === option.id} onClick={() => onChange(option.id)}>{option.label}</button>)}
    </div>
  );
}

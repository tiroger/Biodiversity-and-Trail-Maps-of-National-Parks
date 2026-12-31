"use client";

import { type CSSProperties, type ReactNode, useMemo, useState } from "react";

import { type Sizes, type Tile, wall } from "@/lib/wall";

type Props<T> = { items: T[]; /** All of them if left out. The others fade, and the rest flow together. */ show?: Set<string>; id: (item: T) => string; style?: (item: T) => CSSProperties; className?: (item: T) => string | undefined; children: (item: T, i: number, sizes: string) => ReactNode };
const KINDS: Sizes[] = ["wide", "middle", "phone"];
const place = (tile: Tile, n: number) => ({ [`--x${n}`]: tile.x, [`--y${n}`]: tile.y, [`--w${n}`]: tile.w, [`--h${n}`]: tile.h });
/** Tall tiles crop the sides of a photo, so they need more pixels than their width. */
const need = ({ w, h }: Tile) => `${Math.ceil(Math.max(w, h * 1.5))}vw`;

/** Photos edge to edge. Point at one and it opens up while its neighbours make room. */
export function Wall<T>({ items, show, id, style, className, children }: Props<T>) {
  const [pointed, setPointed] = useState<string | null>(null);
  const shown = useMemo(() => (show ? items.filter((item) => show.has(id(item))) : items), [items, show, id]);
  const at = shown.findIndex((item) => id(item) === pointed);
  const still = useMemo(() => KINDS.map((kind) => wall(shown.length, kind)), [shown.length]);
  const now = useMemo(() => (at < 0 ? still : [wall(shown.length, "wide", at), ...still.slice(1)]), [still, shown.length, at]);
  // One that is filtered out fades where it would be on the whole wall.
  const whole = useMemo(() => KINDS.map((kind) => wall(items.length, kind).tiles), [items.length]);
  const position = new Map(shown.map((item, i) => [id(item), i]));
  return (
    <ul className="wall" style={{ "--tall-wide": now[0]!.height || 1, "--tall-middle": now[1]!.height || 1, "--tall-phone": now[2]!.height || 1 } as CSSProperties} onPointerLeave={() => setPointed(null)}>
      {items.map((item, i) => {
        const key = id(item);
        const n = position.get(key);
        const places = now.map(({ tiles }, k) => (n === undefined ? whole[k]![i]! : tiles[n]!));
        const calm = still.map(({ tiles }, k) => (n === undefined ? whole[k]![i]! : tiles[n]!));
        return (
          <li key={key} className={`tile ${className?.(item) ?? ""}`} inert={n === undefined} style={{ ...Object.assign({}, ...places.map((tile, k) => place(tile, k + 1))), ...style?.(item) }}
            onPointerEnter={(event) => { if (event.pointerType === "mouse") setPointed(key); }}>
            {children(item, i, `(max-width: 36rem) ${need(calm[2]!)}, (max-width: 64rem) ${need(calm[1]!)}, ${need(calm[0]!)}`)}
          </li>
        );
      })}
    </ul>
  );
}

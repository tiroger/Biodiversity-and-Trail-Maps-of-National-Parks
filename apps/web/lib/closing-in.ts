export type Rect = { x: number; y: number; w: number; h: number };
export type Shape = { path: string; frame: Rect; heart: { x: number; y: number; room: number }; trimmed: boolean };

const mix = (from: number, to: number, t: number) => from + (to - from) * t;

/**
 * Where a park's outline sits as it closes in. At 0 the screen is wholly
 * inside its roomiest point, so only the photo shows. At 1 the whole outline
 * fits in `home`. The photo shrinks with it, and always reaches past its edge.
 */
export function closingIn(shape: Shape, screen: { w: number; h: number }, home: Rect, t: number) {
  const { frame, heart } = shape;
  const end = Math.min(home.w / frame.w, home.h / frame.h);
  const start = Math.max(end, (Math.hypot(screen.w, screen.h) / 2 / heart.room) * 1.05);
  const scale = start ** (1 - t) * end ** t;
  const rest = { x: home.x + home.w / 2 + (heart.x - frame.x - frame.w / 2) * end, y: home.y + home.h / 2 + (heart.y - frame.y - frame.h / 2) * end };
  const x = mix(screen.w / 2, rest.x, t) - heart.x * scale;
  const y = mix(screen.h / 2, rest.y, t) - heart.y * scale;

  // The part of the outline that is on screen, and the smallest photo that covers it.
  const left = Math.max(0, x + frame.x * scale);
  const top = Math.max(0, y + frame.y * scale);
  const right = Math.min(screen.w, x + (frame.x + frame.w) * scale);
  const bottom = Math.min(screen.h, y + (frame.y + frame.h) * scale);
  const size = Math.min(1, Math.max((right - left) / screen.w, (bottom - top) / screen.h) * 1.01);
  const hold = (centre: number, low: number, high: number, half: number) => Math.min(Math.max(centre, high - half), low + half);
  const photo = {
    scale: size,
    x: hold(mix(screen.w / 2, (left + right) / 2, t), left, right, (screen.w * size) / 2) - (screen.w * size) / 2,
    y: hold(mix(screen.h / 2, (top + bottom) / 2, t), top, bottom, (screen.h * size) / 2) - (screen.h * size) / 2,
  };
  return { scale, x, y, photo, seen: { left, top, right, bottom } };
}

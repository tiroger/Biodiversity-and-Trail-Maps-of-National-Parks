/** One recording of an animal, cut to the few seconds worth hearing. */
export type SoundCut = { source: string; /** Where someone said it should start. */ chosen?: string; /** Where it starts in the whole recording, in seconds. */ from: number; seconds: number; levels: Loudness };
/** How loud it is, from 0 to 9, LEVELS times a second. */
export type Loudness = string;
export const LEVELS = 15;

const SIZE = 1024;
const [LOW, HIGH] = [90, 11_000];
const [WIDTH, HEIGHT] = [480, 96];

/** How strong each of `size / 2` pitches is. Works in place, on a real signal. */
function spectrum(samples: Float32Array, start: number): Float32Array {
  const re = new Float32Array(SIZE);
  const im = new Float32Array(SIZE);
  for (let i = 0; i < SIZE; i++) re[reversed[i]!] = (samples[start + i] ?? 0) * window[i]!;
  for (let size = 2; size <= SIZE; size *= 2) {
    const half = size / 2;
    for (let k = 0; k < half; k++) {
      const angle = (-2 * Math.PI * k) / size;
      const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
      for (let a = k; a < SIZE; a += size) {
        const b = a + half;
        const [x, y] = [re[b]! * cos - im[b]! * sin, re[b]! * sin + im[b]! * cos];
        re[b] = re[a]! - x; im[b] = im[a]! - y; re[a]! += x; im[a]! += y;
      }
    }
  }
  return Float32Array.from({ length: SIZE / 2 }, (_, i) => Math.hypot(re[i]!, im[i]!));
}
const window = Float32Array.from({ length: SIZE }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / SIZE));
const reversed = Uint16Array.from({ length: SIZE }, (_, i) => { let out = 0; for (let bit = 1, left = SIZE / 2; left >= 1; bit *= 2, left /= 2) if (i & bit) out += left; return out; });

const middle = (values: number[], share = 0.5) => values.toSorted((a, b) => a - b)[Math.floor((values.length - 1) * share)] ?? 0;

/** Each row is one pitch, low to high, and says how far it stands out from that pitch's usual background, in decibels. */
function standingOut(samples: Float32Array, rate: number, columns: number, rows: number): Float32Array[] {
  const step = Math.max(1, (samples.length - SIZE) / Math.max(1, columns - 1));
  const frames = Array.from({ length: columns }, (_, x) => spectrum(samples, Math.round(x * step)));
  const edge = (row: number) => (LOW * (HIGH / LOW) ** (row / rows) * SIZE) / rate;
  return Array.from({ length: rows }, (_, row) => {
    const from = Math.min(SIZE / 2 - 1, Math.floor(edge(row)));
    const to = Math.min(SIZE / 2, Math.max(from + 1, Math.ceil(edge(row + 1))));
    const loud = frames.map((frame) => { let most = 0; for (let i = from; i < to; i++) most = Math.max(most, frame[i]!); return 20 * Math.log10(most + 1e-5); });
    const background = middle(loud, 0.35);
    return Float32Array.from(loud, (value) => value - background);
  });
}

/** How much is going on, `perSecond` times a second. One bang, or wind, must not win from a whole song, so each pitch counts up to a limit. */
function busyness(samples: Float32Array, rate: number, perSecond: number): number[] {
  const rows = standingOut(samples, rate, Math.max(2, Math.floor((samples.length / rate) * perSecond)), 32);
  return Array.from({ length: rows[0]!.length }, (_, x) => rows.reduce((sum, row) => sum + Math.max(0, Math.min(24, row[x]!) - 7), 0));
}

/** Without the silence before the first sound and after the last one, in seconds. */
export function trimmed(samples: Float32Array, rate: number): { start: number; end: number } {
  const perSecond = 12;
  const busy = busyness(samples, rate, perSecond);
  const enough = middle(busy, 0.96) * 0.3;
  const sounds = busy.map((value, i) => value > enough && (busy[i + 1] ?? 0) + (busy[i - 1] ?? 0) > enough);
  const all = samples.length / rate;
  if (!sounds.includes(true)) return { start: 0, end: all };
  let last = sounds.lastIndexOf(true);
  // Cut off in the middle of its next song: it stops after the one before, if there was a real pause between them.
  if (last > sounds.length - perSecond / 2) {
    let to = last;
    for (let i = last; i >= 0; i--) { if (sounds[i]) to = i; else if (to - i > perSecond * 2.5) { const before = sounds.lastIndexOf(true, i); if (before >= 0) last = before; break; } }
  }
  return { start: Math.max(0, sounds.indexOf(true) / perSecond - 0.25), end: Math.min(all, last / perSecond + 0.7) };
}

/** What to multiply a recording by, so that they all sound about as loud. The same from start to end, or the quiet parts would hiss. */
export function gain(samples: Float32Array, rate: number): number {
  const step = Math.round(rate / 20);
  const loud: number[] = [];
  for (let at = 0; at + step <= samples.length; at += step) { let sum = 0; for (let i = at; i < at + step; i++) sum += samples[i]! ** 2; loud.push(Math.sqrt(sum / step)); }
  return Math.min(40, 0.16 / (middle(loud, 0.95) + 1e-5));
}

/** Where the few seconds start that have the most going on. */
export function liveliest(samples: Float32Array, rate: number, seconds: number): number {
  const all = samples.length / rate;
  if (all <= seconds + 0.5) return 0;
  const perSecond = 8;
  const busy = busyness(samples, rate, perSecond);
  const length = Math.round(seconds * perSecond);
  let sum = busy.slice(0, length).reduce((a, b) => a + b, 0);
  let [best, at] = [sum, 0];
  for (let x = 1; x + length <= busy.length; x++) {
    sum += busy[x + length - 1]! - busy[x - 1]!;
    if (sum > best) [best, at] = [sum, x];
  }
  return Math.max(0, at / perSecond - 0.3);
}

/** A picture of a sound: time from left to right, low to high from the bottom, and denser where it is louder. */
export function voiceprint(samples: Float32Array, rate: number): { width: number; height: number; alpha: Uint8Array } {
  const rows = standingOut(samples, rate, WIDTH, HEIGHT);
  const top = Math.max(12, middle(rows.flatMap((row) => [...row]), 0.995));
  const alpha = new Uint8Array(WIDTH * HEIGHT);
  rows.forEach((row, y) => row.forEach((value, x) => {
    const strength = Math.max(0, Math.min(1, (value - 5) / (top - 5)));
    alpha[(HEIGHT - 1 - y) * WIDTH + x] = Math.round(255 * strength ** 0.9);
  }));
  return { width: WIDTH, height: HEIGHT, alpha };
}

export function levels(samples: Float32Array, rate: number): Loudness {
  const step = rate / LEVELS;
  const loud = Array.from({ length: Math.floor(samples.length / step) }, (_, i) => {
    let sum = 0;
    for (let at = Math.floor(i * step); at < (i + 1) * step; at++) sum += samples[at]! ** 2;
    return 10 * Math.log10(sum / step + 1e-9);
  });
  const [quiet, most] = [middle(loud, 0.1), middle(loud, 0.98)];
  const range = Math.max(6, most - quiet);
  return loud.map((value) => Math.round(9 * Math.max(0, Math.min(1, (value - quiet) / range)))).join("");
}

import { execFile } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { promisify } from "node:util";

import { parse } from "csv-parse/sync";
import sharp from "sharp";

import { gain, levels, type Loudness, liveliest, type SoundCut, trimmed, voiceprint } from "./sounds.ts";

/**
 * npm run sync:sounds - cuts each recording in data/source/sounds.csv to the few
 * seconds worth hearing, and draws its voice. Needs ffmpeg. Run it after a
 * change to that list, and look at the new drawings before keeping them: a
 * person talking, or a car, is easy to see.
 */
const SECONDS = 12;
const RATE = 24_000;
const root = new URL("../../../../", import.meta.url);
const target = new URL("apps/web/public/sounds/", root);
const downloads = new URL("data/build/sounds/", root);
const results = new URL("data/source/sounds.json", root);
const run = promisify(execFile);
const read = (url: URL) => readFileSync(url, "utf8");

const rows = parse(read(new URL("data/source/sounds.csv", root)), { columns: true, skip_empty_lines: true }) as Record<string, string>[];
const before = existsSync(results) ? (JSON.parse(read(results)) as Record<string, SoundCut>) : {};
const cuts: Record<string, SoundCut> = {};
for (const folder of [target, downloads]) mkdirSync(folder, { recursive: true });

async function cut(row: Record<string, string>): Promise<SoundCut> {
  const name = row.name!;
  const [mp3, png, whole] = [new URL(`${name}.mp3`, target), new URL(`${name}.png`, target), new URL(`${name}.original`, downloads)];
  const same = before[name];
  if (same && same.source === row.audio_url && (row.from ?? "") === (same.chosen ?? "") && existsSync(mp3) && existsSync(png)) return same;
  const mark = new URL(`${name}.source`, downloads);
  if (!existsSync(whole) || !existsSync(mark) || read(mark) !== row.audio_url) {
    const response = await fetch(row.audio_url!, { signal: AbortSignal.timeout(60_000) });
    if (!response.ok) throw new Error(`${name}: NPS returned ${response.status}`);
    writeFileSync(whole, Buffer.from(await response.arrayBuffer()));
    writeFileSync(mark, row.audio_url!);
  }
  const samples = await decode(whole);
  const first = row.from ? Number(row.from) : liveliest(samples, RATE, SECONDS);
  const part = samples.subarray(Math.round(first * RATE), Math.round((first + SECONDS) * RATE));
  const { start, end } = trimmed(part, RATE);
  const from = first + start;
  const seconds = end - start;
  await run("ffmpeg", ["-v", "error", "-y", "-ss", `${from}`, "-t", `${seconds}`, "-i", whole.pathname, "-map_metadata", "-1", "-ac", "1", "-ar", "32000",
    "-af", `highpass=f=60,volume=${gain(part, RATE).toFixed(2)},alimiter=limit=0.85:level=false,afade=t=in:d=0.15,afade=t=out:st=${Math.max(0, seconds - 0.4)}:d=0.4`, "-c:a", "libmp3lame", "-b:a", "64k", mp3.pathname]);
  const heard = await decode(mp3);
  const { width, height, alpha } = voiceprint(heard, RATE);
  // White, and see-through where it is quiet, so the page can give it any colour.
  const pixels = Buffer.alloc(width * height * 4, 255);
  alpha.forEach((value, i) => { pixels[i * 4 + 3] = value; });
  await sharp(pixels, { raw: { width, height, channels: 4 } }).png({ palette: true, colours: 32, compressionLevel: 9 }).toFile(png.pathname);
  return { source: row.audio_url!, ...(row.from && { chosen: row.from }), from: Number(from.toFixed(1)), seconds: Number((heard.length / RATE).toFixed(1)), levels: levels(heard, RATE) satisfies Loudness };
}

async function decode(file: URL): Promise<Float32Array> {
  const { stdout } = await run("ffmpeg", ["-v", "error", "-i", file.pathname, "-ac", "1", "-ar", `${RATE}`, "-f", "f32le", "-"], { encoding: "buffer", maxBuffer: 1 << 29 });
  return new Float32Array(stdout.buffer.slice(stdout.byteOffset, stdout.byteOffset + stdout.byteLength));
}

const waiting = [...rows];
await Promise.all(Array.from({ length: 4 }, async () => { for (let row = waiting.shift(); row; row = waiting.shift()) cuts[row.name!] = await cut(row); }));
for (const file of readdirSync(target)) if (!cuts[file.replace(/\.\w+$/, "")]) rmSync(new URL(file, target));
writeFileSync(results, `${JSON.stringify(Object.fromEntries(rows.map(({ name }) => [name, cuts[name!]])), null, 1)}\n`);
console.log(`${rows.length} sounds are in apps/web/public/sounds/.`);

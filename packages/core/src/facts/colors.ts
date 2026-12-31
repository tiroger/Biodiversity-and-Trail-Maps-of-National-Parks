import sharp from "sharp";

/** The colour a park's page takes on: a hue from 0 to 360 and a strength, both in OKLCH. */
export type ParkColor = { hue: number; chroma: number };
/** Kept by photo address, so only new photos are downloaded. */
export type ColorSnapshot = Record<string, ParkColor>;

const linear = (value: number) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);

export function toOklch(red: number, green: number, blue: number): { lightness: number; chroma: number; hue: number } {
  const [r, g, b] = [linear(red / 255), linear(green / 255), linear(blue / 255)] as const;
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const c = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { lightness: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, chroma: Math.hypot(a, c), hue: ((Math.atan2(c, a) * 180) / Math.PI + 360) % 360 };
}

/**
 * The hue that fills most of a photo, with strong colours counting for more.
 * Blue near the top is sky, which every park has, so it hardly counts.
 */
export function strongestColor(pixels: Uint8Array, width: number, height: number): ParkColor {
  const bins = Array.from({ length: 36 }, () => ({ weight: 0, chroma: 0 }));
  for (let i = 0; i < width * height; i++) {
    const { lightness, chroma, hue } = toOklch(pixels[i * 3]!, pixels[i * 3 + 1]!, pixels[i * 3 + 2]!);
    if (lightness < 0.15 || lightness > 0.95) continue;
    const sky = Math.floor(i / width) < height * 0.45 && hue > 210 && hue < 285;
    const weight = chroma ** 1.5 * (sky ? 0.08 : 1);
    const bin = bins[Math.floor(hue / 10) % 36]!;
    bin.weight += weight;
    bin.chroma += weight * chroma;
  }
  // Neighbouring hues look alike, so they are counted together.
  const near = (at: number) => [-2, -1, 0, 1, 2].map((step) => ({ step, bin: bins[(at + step + 36) % 36]!, share: 1 - Math.abs(step) * 0.25 }));
  const score = (at: number) => near(at).reduce((sum, { bin, share }) => sum + bin.weight * share, 0);
  const best = bins.reduce((top, _, at) => (score(at) > score(top) ? at : top), 0);
  const group = near(best);
  const weight = group.reduce((sum, { bin }) => sum + bin.weight, 0);
  if (!weight) return { hue: 200, chroma: 0.02 };
  const turn = group.reduce((sum, { step, bin }) => sum + step * bin.weight, 0) / weight;
  const chroma = group.reduce((sum, { bin }) => sum + bin.chroma, 0) / weight;
  return { hue: Math.round((best * 10 + 5 + turn * 10 + 360) % 360), chroma: Math.round(Math.min(0.2, chroma) * 1000) / 1000 };
}

export async function colorOf(photo: Uint8Array): Promise<ParkColor> {
  const { data, info } = await sharp(photo).resize(72, 72, { fit: "inside" }).flatten().removeAlpha().toColourspace("srgb").raw().toBuffer({ resolveWithObject: true });
  return strongestColor(data, info.width, info.height);
}

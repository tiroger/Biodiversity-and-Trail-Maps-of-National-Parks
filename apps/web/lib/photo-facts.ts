/** Where and when a photo was taken, as the phone noted it. */
export type PhotoFacts = { place: { lat: number; lng: number } | null; /** As YYYY-MM-DD, in the time of the place. */ on: string | null };

const ASCII = 2, LONG = 4, RATIONAL = 5;
type Entry = { kind: number; count: number; at: number };

/**
 * Reads a photo's own notes (EXIF) on this device. JPEG and the iPhone's HEIC
 * wrap them differently, but in both they follow the same few letters.
 */
export function photoFacts(file: ArrayBuffer): PhotoFacts {
  const bytes = new Uint8Array(file);
  for (let i = 0; i + 14 < bytes.length; i++) {
    // "Exif", two zeros, and then "II" or "MM" for the order of the bytes.
    if (bytes[i] !== 0x45 || bytes[i + 1] !== 0x78 || bytes[i + 2] !== 0x69 || bytes[i + 3] !== 0x66 || bytes[i + 4] || bytes[i + 5]) continue;
    const order = bytes[i + 6]!;
    if (order !== bytes[i + 7] || (order !== 0x49 && order !== 0x4d)) continue;
    try {
      const facts = notes(new DataView(file, i + 6), order === 0x49);
      if (facts.place || facts.on) return facts;
    } catch { /* The letters were there by chance, or the notes are damaged. */ }
  }
  return { place: null, on: null };
}

function notes(view: DataView, little: boolean): PhotoFacts {
  const short = (at: number) => view.getUint16(at, little), long = (at: number) => view.getUint32(at, little);
  const list = (at: number) => new Map(Array.from({ length: Math.min(short(at), 200) }, (_, i): [number, Entry] => {
    const own = at + 2 + i * 12;
    const kind = short(own + 2), count = long(own + 4);
    const size = count * ({ [ASCII]: 1, [LONG]: 4, [RATIONAL]: 8 }[kind] ?? 2);
    return [short(own), { kind, count, at: size > 4 ? long(own + 8) : own + 8 }];
  }));
  const text = (entry?: Entry) => (entry?.kind === ASCII ? String.fromCharCode(...Array.from({ length: Math.min(entry.count, 40) }, (_, i) => view.getUint8(entry.at + i))).replace(/\0.*$/s, "") : "");
  const degrees = (entry?: Entry) => (entry?.kind === RATIONAL && entry.count === 3 ? [1, 60, 3600].reduce((sum, part, i) => sum + long(entry.at + i * 8) / (long(entry.at + i * 8 + 4) || 1) / part, 0) : NaN);

  if (short(2) !== 42) return { place: null, on: null };
  const main = list(long(4));
  const more = main.get(0x8769), gps = main.get(0x8825);
  const day = /^(\d{4}):(\d\d):(\d\d) /.exec(text(more && list(long(more.at)).get(0x9003)) || text(main.get(0x0132)));
  const spot = gps && list(long(gps.at));
  const lat = degrees(spot?.get(2)) * (text(spot?.get(1)) === "S" ? -1 : 1);
  const lng = degrees(spot?.get(4)) * (text(spot?.get(3)) === "W" ? -1 : 1);
  return {
    // A phone that did not know where it was may write zeros.
    place: Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && (lat || lng) ? { lat, lng } : null,
    on: day && Number(day[1]) > 1990 ? `${day[1]}-${day[2]}-${day[3]}` : null,
  };
}

import type { OpenStatus, TimedEntry, TriState } from "../vocab.ts";

/** The parts of an NPS API /parks record this project uses. */
export type NpsPark = {
  parkCode: string;
  url: string;
  description: string;
  weatherInfo: string;
  activities: { name: string }[];
  entranceFees: { cost: string; title: string; description: string }[];
  images: { url: string; title: string; altText: string; caption: string; credit: string }[];
};

/** A place with a passport stamp. NPS gives it no position. */
export type NpsStampPlace = { id: string; label: string; parks: { parkCode: string }[] };

export type ParkProfile = {
  npsApiCode: string;
  summary: string;
  description: string;
  weather: string | null;
  url: string;
  vehicleFeeUsd: number | null;
  timedEntry: TimedEntry;
  timedEntryNote: string | null;
  fees: { title: string; amountUsd: number; description: string | null }[];
  activities: string[];
  images: { url: string; title: string | null; altText: string; caption: string | null; credit: string; npsPhoto: boolean }[];
};

const SUMMARY_LIMIT = 320;

/** Whole sentences up to the limit; never cut mid-sentence unless the first is too long. */
export function summarise(text: string): string {
  const sentences = text.trim().split(/(?<=[.!?])\s+(?=[A-Z"“])/);
  let summary = sentences[0] ?? "";
  for (const sentence of sentences.slice(1)) {
    if (summary.length + sentence.length + 1 > SUMMARY_LIMIT) break;
    summary += ` ${sentence}`;
  }
  return summary.length <= SUMMARY_LIMIT ? summary : `${summary.slice(0, SUMMARY_LIMIT - 1).trimEnd()}…`;
}

function amount(cost: string, context: string): number {
  const value = Number(cost);
  if (cost.trim() === "" || !Number.isFinite(value) || value < 0) throw new Error(`${context}: bad fee "${cost}"`);
  return value;
}

export function toProfile(park: NpsPark): ParkProfile {
  const fees = park.entranceFees.map((fee) => ({
    title: fee.title,
    amountUsd: amount(fee.cost, `${park.parkCode} ${fee.title}`),
    description: fee.description.trim() || null,
  }));
  const vehicle = fees.find((fee) => fee.title === "Entrance - Private Vehicle");
  // NPS publishes timed entry as a fee line whose title says where it applies.
  // Only "- Park" covers the whole park. No such line proves nothing, so the
  // alternative is "unknown".
  const entry = fees.filter((fee) => /^Timed Entry Reservation/i.test(fee.title));
  const wholePark = entry.some((fee) => /- Park$/i.test(fee.title));
  return {
    npsApiCode: park.parkCode,
    summary: summarise(park.description),
    description: park.description.trim(),
    weather: park.weatherInfo.trim() || null,
    url: park.url,
    vehicleFeeUsd: vehicle?.amountUsd ?? null,
    timedEntry: wholePark ? "whole_park" : entry.length ? "some_places" : "unknown",
    timedEntryNote: entry.map((fee) => [`$${fee.amountUsd}`, fee.description].filter(Boolean).join(": ")).join(" ") || null,
    fees,
    activities: [...new Set(park.activities.map((activity) => activity.name))].sort(),
    images: park.images.map((image) => ({
      url: image.url,
      title: image.title.trim() || null,
      altText: image.altText.trim() || image.title.trim() || "Park photo",
      caption: image.caption.trim() || null,
      credit: image.credit.trim() || "Photographer not named by NPS",
      npsPhoto: /\bNPS\b|National Park Service/i.test(image.credit),
    })),
  };
}

export type NpsCampground = {
  id: string;
  name: string;
  parkCode: string;
  description: string;
  latitude: string;
  longitude: string;
  reservationUrl: string;
  amenities: { potableWater: string[]; showers: string[] };
  numberOfSitesReservable: string;
  numberOfSitesFirstComeFirstServe: string;
  campsites: { totalSites: string };
  operatingHours: {
    description: string;
    standardHours: Record<string, string>;
    exceptions: { name: string; startDate: string; endDate: string; exceptionHours: Record<string, string> | null }[];
  }[];
};

export type NpsAlert = { id: string; parkCode: string; title: string; description: string; category: string; url: string; lastIndexedDate: string };

export type NpsThing = {
  id: string;
  title: string;
  shortDescription: string;
  url: string;
  duration: string;
  season: string[];
  arePetsPermitted: string;
  isReservationRequired: string;
  activities: { name: string }[];
  relatedParks: { parkCode: string }[];
};

/** One download of everything this project reads from NPS. */
export type NpsSnapshot = {
  fetched_on: string;
  parks: NpsPark[];
  campgrounds: NpsCampground[];
  alerts: NpsAlert[];
  thingstodo: NpsThing[];
  /** Not in a download from before 2027. */
  stamps?: NpsStampPlace[];
};

const DAY_MS = 86_400_000;
/** Closures that say nothing about the same dates next year. */
const ONE_OFF = /flood|fire|storm|hurricane|construction|rehabilitation|repair|damage|shutdown|emergency|delayed/i;
const SEASONAL_TEXT = /seasonal|for the season|closed in|closes in|winter|reopens/i;

const everyHour = (hours: Record<string, string> | null) => new Set(Object.values(hours ?? {}));

/**
 * Whether a campground is open in each month of a typical year.
 *
 * NPS lists the coming winter's closure with dates, not a yearly rule, so
 * dates are folded onto one calendar year. One-off closures and entries that
 * contradict their own description become "unknown" rather than a guess.
 */
export function openMonths(campground: Pick<NpsCampground, "operatingHours">): OpenStatus[] {
  const unknown = Array<OpenStatus>(12).fill("unknown");
  const hours = campground.operatingHours[0];
  if (!hours) return unknown;
  const normally = everyHour(hours.standardHours);
  if (!normally.size) return unknown;
  const usual: OpenStatus = normally.size === 1 && normally.has("Closed") ? "closed" : "open";

  if (!hours.exceptions.length) {
    if (usual === "closed") return unknown; // Closed right now, with no word on when it reopens.
    const yearRound = /year[- ]?(a)?round|all year/i.test(hours.description);
    return !yearRound && SEASONAL_TEXT.test(hours.description) ? unknown : Array<OpenStatus>(12).fill("open");
  }

  const days = new Map<string, OpenStatus>();
  for (const exception of hours.exceptions) {
    const values = everyHour(exception.exceptionHours);
    const status: OpenStatus = ONE_OFF.test(exception.name) ? "unknown"
      : values.size ? (values.size === 1 && values.has("Closed") ? "closed" : "open")
        : /clos/i.test(exception.name) ? "closed" : "unknown";
    const start = Date.parse(exception.startDate);
    const end = Math.min(Date.parse(exception.endDate), start + 365 * DAY_MS);
    for (let time = start; time <= end; time += DAY_MS) {
      const day = new Date(time).toISOString().slice(5, 10);
      const earlier = days.get(day);
      // Where two entries overlap, the one that departs from the usual hours wins.
      if (!earlier || earlier === usual || (earlier === "unknown" && status !== usual)) days.set(day, status);
    }
  }
  if (usual === "closed" && ![...days.values()].includes("open")) return unknown;
  return unknown.map((_, month) => {
    const length = new Date(Date.UTC(2027, month + 1, 0)).getUTCDate();
    const seen = new Set(Array.from({ length }, (_, i) =>
      days.get(`${String(month + 1).padStart(2, "0")}-${String(i + 1).padStart(2, "0")}`) ?? usual));
    return seen.size === 1 ? [...seen][0]! : seen.has("unknown") ? "unknown" : "part";
  });
}

export function yesNo(values: string[]): TriState {
  if (values.some((value) => value.startsWith("Yes"))) return "yes";
  const stated = values.filter((value) => value.trim());
  if (!stated.length) return "unknown";
  return stated.every((value) => /^(none|no water|water|but not potable)$/i.test(value.trim())) ? "no" : "yes";
}

/** NPS writes both "0" and "" when it has no figure. */
export const siteCount = (value: string): number | null => (Number(value) > 0 ? Number(value) : null);

const MINUTES: Record<string, number> = { minute: 1, hour: 60, day: 1440 };

export function durationMinutes(text: string | undefined): [number, number] | null {
  const match = /^(\d+)(?:\s*-\s*(\d+))?\s*(minute|hour|day)s?$/i.exec((text ?? "").trim());
  if (!match) return null;
  const unit = MINUTES[match[3]!.toLowerCase()]!;
  return [Number(match[1]) * unit, Number(match[2] ?? match[1]) * unit];
}

/**
 * NPS files Sequoia and Kings Canyon campgrounds under one code. Checked
 * against the official boundaries on 2026-12-30: all 15 fall north or south of
 * this line, with none between 36.64 and 36.73.
 */
export const isKingsCanyon = (latitude: number): boolean => latitude > 36.69;
/** Stamp places have no position. Their visitor centers do, and were checked against the same line on 2027-01-01. */
export const isKingsCanyonStamp = (label: string): boolean => /Kings Canyon|Grant Grove|Cedar Grove/i.test(label);

/** One place can be listed twice, once as a visitor center and once as a place, and has one stamp. */
export function stampPlaces(records: NpsStampPlace[], code: string): { place_id: string; name: string }[] {
  const names = new Map<string, { place_id: string; name: string }>();
  for (const { id, label, parks } of records.toSorted((a, b) => (a.id < b.id ? -1 : 1))) {
    const name = label.trim();
    if (name && parks.some(({ parkCode }) => parkCode === code) && !names.has(name.toLowerCase())) names.set(name.toLowerCase(), { place_id: id.toLowerCase(), name });
  }
  return [...names.values()].toSorted((a, b) => a.name.localeCompare(b.name, "en"));
}

async function list<T>(endpoint: string, codes: string[], apiKey: string): Promise<T[]> {
  const response = await fetch(`https://developer.nps.gov/api/v1/${endpoint}?parkCode=${codes.join(",")}&limit=5000`, {
    headers: { "X-Api-Key": apiKey }, signal: AbortSignal.timeout(60_000),
  });
  if (!response.ok) throw new Error(`NPS ${endpoint} returned ${response.status}`);
  const body = (await response.json()) as { total: string; data: T[] };
  if (body.data.length !== Number(body.total)) throw new Error(`NPS ${endpoint}: got ${body.data.length} of ${body.total}`);
  return body.data;
}

export const fetchAlerts = (codes: string[], apiKey: string) => list<NpsAlert>("alerts", codes, apiKey);

export async function fetchNps(codes: string[], apiKey: string): Promise<NpsSnapshot> {
  const [parks, campgrounds, alerts, thingstodo, stamps] = await Promise.all([
    list<NpsPark>("parks", codes, apiKey), list<NpsCampground>("campgrounds", codes, apiKey), fetchAlerts(codes, apiKey), list<NpsThing>("thingstodo", codes, apiKey),
    list<NpsStampPlace>("passportstamplocations", codes, apiKey),
  ]);
  const received = new Set(parks.map((park) => park.parkCode));
  const missing = codes.filter((code) => !received.has(code));
  if (missing.length) throw new Error(`NPS returned no record for: ${missing.join(", ")}`);
  return { fetched_on: new Date().toISOString().slice(0, 10), parks, campgrounds, alerts, thingstodo, stamps };
}

/** Updates run with nobody watching, so a download that has lost half of something is refused. Notices come and go, so they are not counted. */
export function checkNothingVanished(before: NpsSnapshot, now: NpsSnapshot): void {
  for (const part of ["parks", "campgrounds", "thingstodo", "stamps"] as const) {
    const [sent, had] = [now[part]?.length ?? 0, before[part]?.length ?? 0];
    if (sent < had / 2) throw new Error(`NPS sent ${sent} ${part}. Last time there were ${had}.`);
  }
}

import type { TriState } from "../vocab.ts";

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

export type ParkProfile = {
  npsApiCode: string;
  summary: string;
  description: string;
  weather: string | null;
  url: string;
  vehicleFeeUsd: number | null;
  reservationRequired: TriState;
  reservationNote: string | null;
  fees: { title: string; amountUsd: number; description: string | null }[];
  activities: string[];
  images: { url: string; title: string | null; altText: string; caption: string | null; credit: string }[];
};

const NPS_PARKS_URL = "https://developer.nps.gov/api/v1/parks";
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
  // NPS publishes a reservation as a fee line. No such line does not prove
  // that none is needed, so the alternative is "unknown", never "no".
  const reservation = fees.find((fee) => /timed entry|reservation/i.test(fee.title));
  return {
    npsApiCode: park.parkCode,
    summary: summarise(park.description),
    description: park.description.trim(),
    weather: park.weatherInfo.trim() || null,
    url: park.url,
    vehicleFeeUsd: vehicle?.amountUsd ?? null,
    reservationRequired: reservation ? "yes" : "unknown",
    reservationNote: reservation ? [reservation.title, reservation.description].filter(Boolean).join(": ") : null,
    fees,
    activities: [...new Set(park.activities.map((activity) => activity.name))].sort(),
    images: park.images.map((image) => ({
      url: image.url,
      title: image.title.trim() || null,
      altText: image.altText.trim() || image.title.trim() || "Park photo",
      caption: image.caption.trim() || null,
      credit: image.credit.trim() || "National Park Service",
    })),
  };
}

export async function fetchNpsParks(codes: string[], apiKey: string): Promise<NpsPark[]> {
  const url = `${NPS_PARKS_URL}?parkCode=${codes.join(",")}&limit=${codes.length}`;
  const response = await fetch(url, { headers: { "X-Api-Key": apiKey }, signal: AbortSignal.timeout(60_000) });
  if (!response.ok) throw new Error(`NPS API returned ${response.status}`);
  const body = (await response.json()) as { data: NpsPark[] };
  const received = new Set(body.data.map((park) => park.parkCode));
  const missing = codes.filter((code) => !received.has(code));
  if (missing.length) throw new Error(`NPS API returned no record for: ${missing.join(", ")}`);
  return body.data;
}

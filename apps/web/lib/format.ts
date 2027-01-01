export const shortName = (name: string) => name.replace(/^National Park of /, "").replace(/ National Park( and Preserve)?$/, "");
/** What a park is, for the stamp with the park's own name. */
export const parkKind = (name: string) => (name.endsWith("and Preserve") ? "National Park and Preserve" : "National Park");
export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const STATES: Record<string, string> = {
  AK: "Alaska", AR: "Arkansas", AS: "American Samoa", AZ: "Arizona", CA: "California", CO: "Colorado", FL: "Florida", HI: "Hawaii",
  ID: "Idaho", IN: "Indiana", KY: "Kentucky", ME: "Maine", MI: "Michigan", MN: "Minnesota", MO: "Missouri", MT: "Montana",
  NC: "North Carolina", ND: "North Dakota", NM: "New Mexico", NV: "Nevada", OH: "Ohio", OR: "Oregon", SC: "South Carolina",
  SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah", VA: "Virginia", VI: "U.S. Virgin Islands", WA: "Washington",
  WV: "West Virginia", WY: "Wyoming",
};
/** The letters a state is known by, from its name. */
export const stateCode = (name: string) => Object.keys(STATES).find((code) => STATES[code] === name);
const list = new Intl.ListFormat("en", { type: "conjunction" });
export const stateNames = (codes: string[]) => list.format(codes.map((code) => STATES[code] ?? code).sort());

export function area(acres: number): string {
  const miles = acres / 640;
  return miles < 1 ? `${Math.round(acres).toLocaleString("en-US")} acres` : `${Math.round(miles).toLocaleString("en-US")} square mile${Math.round(miles) === 1 ? "" : "s"}`;
}

const long = new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "UTC" });
export const dayName = (day: string) => long.format(new Date(`${day}T00:00:00Z`));
const short = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });
/** "Aug 4, 2026", as on a stamp. */
export const stampDay = (day: string) => short.format(new Date(`${day}T00:00:00Z`));
const monthDay = new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", timeZone: "UTC" });
/** "April 3 to 5, 2025", or one day if the visit was that short. */
export function daysName(from: string, to: string): string {
  if (from === to) return dayName(from);
  if (from.slice(0, 4) !== to.slice(0, 4)) return `${dayName(from)} to ${dayName(to)}`;
  const end = from.slice(0, 7) === to.slice(0, 7) ? String(Number(to.slice(8))) : monthDay.format(new Date(`${to}T00:00:00Z`));
  return `${monthDay.format(new Date(`${from}T00:00:00Z`))} to ${end}, ${to.slice(0, 4)}`;
}
const written = (style: Intl.DateTimeFormatOptions) => { const format = new Intl.DateTimeFormat("en-US", { ...style, timeZone: "UTC" }); return (moment: string) => format.format(new Date(`${moment.slice(0, 10)}T${moment.slice(11) || "00:00:00"}Z`)); };
/** These read a day or a moment as it was on the clock there. */
export const weekday = written({ weekday: "long", month: "long", day: "numeric" });
export const monthName = written({ month: "long", year: "numeric" });
export const clockName = written({ weekday: "long", month: "long", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
export const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

/** A moment, in the visitor's own time: "today at 2:15 PM". */
export function momentName(moment: string): string {
  const then = new Date(moment);
  const time = then.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  return `${then.toDateString() === new Date().toDateString() ? "today" : `on ${then.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}`} at ${time}`;
}
/** Today where the visitor is, not in UTC. */
export const today = () => { const now = new Date(); return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10); };

export function duration(min: number | null, max: number | null): string | null {
  if (min === null || max === null) return null;
  const unit = max >= 1440 ? 1440 : max > 90 ? 60 : 1;
  const name = { 1440: "day", 60: "hour", 1: "minute" }[unit];
  const show = (value: number) => String(Math.round((value / unit) * 10) / 10);
  return `${min === max ? show(max) : `${show(min)} to ${show(max)}`} ${name}${max / unit === 1 ? "" : "s"}`;
}

/** Wikimedia makes only these widths. */
const WIKIMEDIA_WIDTHS = [250, 500, 960, 1280];
/** NPS and Wikimedia both resize their photos. The originals are several megabytes each. */
export const parkPhoto = (url: string, width: number, square = false) =>
  /^https:\/\/thumb\.wikimedia\.org\//.test(url)
    ? url.replace(/\/\d+px-/, `/${WIKIMEDIA_WIDTHS.find((size) => size >= width) ?? 1280}px-`)
    : `${url}?width=${width}${square ? `&height=${width}&mode=crop` : ""}&quality=80`;
/** The same photo at several widths, for the browser to choose from. */
export const parkPhotos = (url: string) => [480, 800, 1200, 1800].map((width) => `${parkPhoto(url, width)} ${/wikimedia/.test(url) ? { 480: 500, 800: 960, 1200: 1280, 1800: 1280 }[width] : width}w`).filter((entry, i, all) => all.indexOf(entry) === i).join(", ");
export const photoCredit = (credit: string) => `Photo: ${credit.replace(/^NPS Photo( by )?/i, (_, by) => (by ? "NPS / " : "NPS"))}`;

/** One park photo for the full-screen viewer. */
export const parkShot = ({ url, alt, credit }: { url: string; alt: string; credit: string }) =>
  ({ small: parkPhoto(url, 800), large: parkPhoto(url, 1800), caption: alt, credit: photoCredit(credit) });

/** Links come from outside data, so only web addresses are followed. */
export const webLink = (url: string | null) => (url && /^https?:\/\//i.test(url) ? url : null);

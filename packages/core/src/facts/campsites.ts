import type { TriState } from "../vocab.ts";

/** What Recreation.gov says about single campsites, and how last year's bookings of them went. */

export const SITE_KINDS = ["any", "tent", "rv", "walk_in", "group", "cabin", "horse"] as const;
export type SiteKind = (typeof SITE_KINDS)[number];

/** How many days ahead each share of the nights is known for, from far away to the day itself. */
export const DAYS_AHEAD = [330, 300, 270, 240, 210, 190, 180, 170, 150, 135, 120, 105, 90, 75, 60, 50, 40, 30, 21, 14, 10, 7, 5, 3, 1, 0] as const;

/** One site in one month: nights it could be booked, nights it was, how many days ahead the usual night went (-1 if that stayed free), and nights that were booked again after somebody cancelled. */
export type SiteMonth = [open: number, taken: number, ahead: number, again: number];
export type CampsiteCut = {
  id: string; name: string; loop: string | null; kind: SiteKind; at: [longitude: number, latitude: number] | null;
  people: number | null; vehicle_ft: number | null; shade: TriState; electric: TriState; campfire: TriState; pets: TriState; accessible: boolean; reservable: boolean;
  /** The end of its address at Recreation.gov, and who took it. */
  photo: [file: string, credit: string | null] | null;
  months: Record<string, SiteMonth>;
};
/** All of a campground's sites in one month. `gone` is the percentage of nights booked by each of DAYS_AHEAD. `again` and `late` are the percentages of booked nights that were booked again after a cancellation, and whose last booking came in the final week. */
export type CampgroundMonth = { open: number; taken: number; gone: number[]; again: number; late: number };
export type CampgroundCut = { name: string; sites: CampsiteCut[]; months: Record<string, CampgroundMonth> };
/** One of Recreation.gov's yearly files, and when it last changed. */
export type BookingsFile = { year: number; changed: string };
export type CampsiteSnapshot = {
  fetched_on: string;
  /** The first and last night of the bookings. */
  nights: [string, string];
  /** The file they came from, how many there were, and the campgrounds they were counted for. */
  bookings: BookingsFile & { count: number; campgrounds: string[] };
  campgrounds: Record<string, CampgroundCut>;
};

/** New site details with the bookings that were counted before, which are only published once a year. */
export function keepBookings(last: CampsiteSnapshot, { fetched_on, campgrounds }: Pick<CampsiteSnapshot, "fetched_on" | "campgrounds">): CampsiteSnapshot {
  const counted = new Set(last.bookings.campgrounds);
  const kept = Object.fromEntries(Object.entries(campgrounds).map(([id, campground]) => {
    const before = new Map(last.campgrounds[id]?.sites.map((site) => [site.id, site.months]));
    return [id, { ...campground, months: last.campgrounds[id]?.months ?? {}, sites: campground.sites.map((site) => ({ ...site, months: before.get(site.id) ?? {} })) }];
  }));
  // One that is away for a week loses its bookings, so it is counted again when it comes back.
  return { fetched_on, nights: last.nights, bookings: { ...last.bookings, campgrounds: Object.keys(kept).filter((id) => counted.has(id)).sort() }, campgrounds: kept };
}

/** Whether this file is the one already counted, for every campground. */
export function isCounted({ bookings, campgrounds }: CampsiteSnapshot, file: BookingsFile): boolean {
  return file.year === bookings.year && file.changed === bookings.changed && Object.keys(campgrounds).every((id) => bookings.campgrounds.includes(id));
}

/** Half a download is worse than last week's. */
export function checkCampsites(last: CampsiteSnapshot, now: CampsiteSnapshot): void {
  const size = ({ campgrounds }: CampsiteSnapshot) => [Object.keys(campgrounds).length, Object.values(campgrounds).reduce((sum, { sites }) => sum + sites.length, 0)] as const;
  const [[camps, sites], [hadCamps, hadSites]] = [size(now), size(last)];
  if (camps < hadCamps / 2 || sites < hadSites / 2) throw new Error(`Recreation.gov sent ${camps} campgrounds with ${sites} sites. Last time there were ${hadCamps} with ${hadSites}.`);
}

export const PHOTOS = "https://cdn.recreation.gov/public/";

/** Recreation.gov's number for a campground, from the address NPS gives for reserving it. */
export const facilityOf = (url: string | null): string | null => /^https?:\/\/(?:www\.)?recreation\.gov\/.*?(\d{5,})/.exec(url ?? "")?.[1] ?? null;

export type RidbSite = {
  CampsiteID: string; CampsiteName: string; Loop: string; CampsiteType: string; TypeOfUse: string; CampsiteAccessible: boolean; CampsiteReservable: boolean;
  CampsiteLatitude: number; CampsiteLongitude: number;
  ATTRIBUTES?: { AttributeName: string; AttributeValue: string }[];
  PERMITTEDEQUIPMENT?: { EquipmentName: string; MaxLength: number }[];
  ENTITYMEDIA?: { MediaType: string; URL: string; Credits: string; IsPrimary: boolean; IsPreview: boolean; Title: string }[];
};

/** Null for what a family cannot sleep in, such as a picnic table or the host's own place. */
export function kindOfSite(type: string, use: string): SiteKind | null {
  if (use !== "Overnight" || /MANAGEMENT|PICNIC|PARKING|BOAT/.test(type)) return null;
  if (/EQUESTRIAN/.test(type)) return "horse";
  if (/^GROUP/.test(type)) return "group";
  if (/CABIN|SHELTER|YURT/.test(type)) return "cabin";
  if (/WALK TO|HIKE TO/.test(type)) return "walk_in";
  if (/^TENT ONLY/.test(type)) return "tent";
  return /^RV/.test(type) ? "rv" : "any";
}

/** Some sites say in their name what nothing else says: bears are about and no tent is allowed, or the other way round. */
export function readName(name: string, kind: SiteKind): { name: string; kind: SiteKind; ours: boolean } {
  return {
    name: name.replace(/^(?!.*group).+ site #?0*(?=\d)/i, "").replace(/\s*\((hard.sided only|tents only|admin|accessible site)\)$/i, ""),
    kind: /hard.sided/i.test(name) ? "rv" : /tents only/i.test(name) ? "tent" : kind,
    // Kept for the park's own people.
    ours: !/\(admin\)/i.test(name),
  };
}

const TIDY: [RegExp, string][] = [[/\s+/g, " "], [/^(Loop )?0+(?=\d)/i, "$1"]];
const tidy = (text: string) => TIDY.reduce((now, [from, to]) => now.replace(from, to), (text ?? "").trim());
const yes = (value: string | undefined): TriState => (/^(y|yes|full|partial|true|pets allowed|campfire allowed|domestic.*)$/i.test(value?.trim() ?? "") ? "yes" : /^(n|no|none|false)$/i.test(value?.trim() ?? "") ? "no" : "unknown");
const number = (value: string | undefined) => { const n = Number.parseInt(value ?? "", 10); return n > 0 ? n : null; };

export function toCampsite(site: RidbSite): CampsiteCut | null {
  const kind = kindOfSite(site.CampsiteType, site.TypeOfUse);
  if (!kind) return null;
  const said = new Map((site.ATTRIBUTES ?? []).map((entry) => [entry.AttributeName.toLowerCase(), entry.AttributeValue]));
  const electric = said.get("electricity hookup");
  const equipment = site.PERMITTEDEQUIPMENT ?? [];
  const longest = Math.max(0, ...equipment.filter(({ EquipmentName }) => /RV|TRAILER|MOTOR|CAMPER|CARAVAN|WHEEL/i.test(EquipmentName)).map(({ MaxLength }) => MaxLength || 0));
  const images = (site.ENTITYMEDIA ?? []).filter(({ MediaType, URL }) => MediaType === "Image" && URL?.startsWith(PHOTOS));
  // The parking pad has its own photo, and a tent does not go there.
  const image = images.find(({ IsPrimary }) => IsPrimary) ?? images.find(({ Title }) => !/parking|pad|map/i.test(Title ?? "")) ?? images[0];
  const placed = Math.abs(site.CampsiteLatitude) > 1 && Math.abs(site.CampsiteLongitude) > 1;
  const loop = tidy(site.Loop).replace(/^0$/, "");
  return {
    id: site.CampsiteID, name: tidy(site.CampsiteName), loop: loop || null, kind,
    at: placed ? [Number(site.CampsiteLongitude.toFixed(6)), Number(site.CampsiteLatitude.toFixed(6))] : null,
    people: number(said.get("max num of people")),
    vehicle_ft: longest || (["any", "rv"].includes(kind) ? number(said.get("max vehicle length")) : null),
    shade: yes(said.get("shade")), electric: / ELECTRIC/.test(site.CampsiteType) || number(electric) ? "yes" : /NONELECTRIC/.test(site.CampsiteType) ? "no" : "unknown",
    campfire: yes(said.get("campfire allowed")), pets: yes(said.get("pets allowed")), accessible: site.CampsiteAccessible, reservable: site.CampsiteReservable,
    photo: image ? [image.URL.slice(PHOTOS.length), image.Credits?.trim() || null] : null, months: {},
  };
}

/** One booking. Days are numbers, counted from the same day. */
export type Booking = { site: string; first: number; nights: number; ordered: number };

/** A site nobody books for longer than this was closed, as far as anyone can tell. */
const LONGEST_EMPTY = 30;
/** More bookings of one night than this are people who share the place, as at Camp 4, and not one cancellation after another. */
const MOST_PER_NIGHT = 4;

/**
 * How each night of one campground was booked. The list of bookings has no mark
 * for a cancelled one, but a night can only be booked twice when the first
 * booking was given up. A night that was cancelled and never booked again
 * still counts as taken.
 */
export function bookingsByMonth(bookings: Booking[], monthOf: (day: number) => number): { sites: Map<string, Record<string, SiteMonth>>; months: Record<string, CampgroundMonth> } {
  const sites = new Map<string, Map<number, { first: number; last: number; times: number }>>();
  const openNights = new Set<number>();
  for (const { site, first, nights, ordered } of bookings) {
    let taken = sites.get(site);
    if (!taken) sites.set(site, (taken = new Map()));
    for (let night = first; night < first + nights; night++) {
      const ahead = Math.max(0, night - ordered);
      const known = taken.get(night);
      openNights.add(night);
      if (!known) taken.set(night, { first: ahead, last: ahead, times: 1 });
      else { known.first = Math.max(known.first, ahead); known.last = Math.min(known.last, ahead); known.times++; }
    }
  }
  for (const [site, taken] of sites) {
    let times = 0;
    for (const night of taken.values()) times += night.times;
    if (times / taken.size > MOST_PER_NIGHT) sites.delete(site);
  }
  const whole = new Map<number, { open: number; firsts: number[]; again: number; late: number }>();
  const result = new Map<string, Record<string, SiteMonth>>();
  for (const [site, taken] of sites) {
    const nights = [...taken.keys()].sort((a, b) => a - b);
    const months = new Map<number, { leads: number[]; taken: number; again: number }>();
    const note = (night: number) => {
      const month = monthOf(night);
      const mine = months.get(month) ?? { leads: [], taken: 0, again: 0 };
      const all = whole.get(month) ?? { open: 0, firsts: [], again: 0, late: 0 };
      months.set(month, mine);
      whole.set(month, all);
      const known = taken.get(night);
      mine.leads.push(known?.first ?? -1);
      all.open++;
      if (!known) return;
      mine.taken++;
      all.firsts.push(known.first);
      if (known.times > 1) { mine.again++; all.again++; }
      if (known.last <= 7) all.late++;
    };
    nights.forEach((night, i) => {
      note(night);
      const next = nights[i + 1];
      if (next !== undefined && next - night <= LONGEST_EMPTY) for (let empty = night + 1; empty < next; empty++) if (openNights.has(empty)) note(empty);
    });
    result.set(site, Object.fromEntries([...months].map(([month, { leads, taken: booked, again }]) => [month, [leads.length, booked, leads.sort((a, b) => a - b)[leads.length >> 1]!, again]])));
  }
  const share = (part: number, of: number) => Math.round((part / of) * 100);
  return {
    sites: result,
    months: Object.fromEntries([...whole].map(([month, { open, firsts, again, late }]) => [month, {
      open, taken: firsts.length, gone: DAYS_AHEAD.map((days) => share(firsts.filter((first) => first >= days).length, open)), again: share(again, firsts.length), late: share(late, firsts.length),
    }])),
  };
}

/** How many days ahead half of the nights were booked, or null if that never came. */
export const halfGone = (gone: number[]): number | null => DAYS_AHEAD[gone.findIndex((share) => share >= 50)] ?? null;

/** Sites whose position is a mistake: more than 3 km from the middle of their campground, or in one place with many others. */
export function strays(sites: Pick<CampsiteCut, "id" | "at">[]): Set<string> {
  const placed = sites.flatMap(({ id, at }) => (at ? [{ id, at }] : []));
  const middle = [0, 1].map((axis) => placed.map(({ at }) => at[axis]!).sort((a, b) => a - b)[placed.length >> 1] ?? 0);
  const here = Map.groupBy(placed, ({ at }) => at.join());
  const km = ([longitude, latitude]: [number, number]) => Math.hypot((longitude - middle[0]!) * Math.cos(latitude * Math.PI / 180), latitude - middle[1]!) * 111.3;
  return new Set(placed.filter(({ at }) => km(at) > 3 || here.get(at.join())!.length > 4).map(({ id }) => id));
}

/** What a site does not say is left out of the file, and put back here. */
const SAYS_NOTHING = { loop: null, at: null, people: null, vehicle_ft: null, shade: "unknown", electric: "unknown", campfire: "unknown", pets: "unknown", accessible: false, reservable: true, photo: null } satisfies Partial<CampsiteCut>;
export const shorten = (site: CampsiteCut) => Object.fromEntries(Object.entries(site).filter(([key, value]) => !(key in SAYS_NOTHING) || SAYS_NOTHING[key as keyof typeof SAYS_NOTHING] !== value)) as Partial<CampsiteCut>;
export const lengthen = (site: Partial<CampsiteCut>) => ({ ...SAYS_NOTHING, ...site }) as CampsiteCut;

/** One line of a file with commas and quotes. */
export function fields(line: string): string[] {
  const found: string[] = [];
  for (const [, quoted, bare] of line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)) found.push(quoted?.replaceAll('""', '"') ?? bare ?? "");
  return found;
}

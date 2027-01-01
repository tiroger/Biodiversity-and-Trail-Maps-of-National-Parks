import type { Camp, CampMonth, CampPlan, Campsite } from "@parks/core/camp";
import { DAYS_AHEAD } from "@parks/core/campsites";

import { count, MONTHS, webLink } from "./format";
import type { HelperPick, Need } from "./helper-answer";

const plans = new Map<string, Promise<CampPlan>>();
/** One campground's sites, downloaded once. */
export function planOf(id: string): Promise<CampPlan> {
  let plan = plans.get(id);
  if (!plan) {
    plan = fetch(`/camp/data/${encodeURIComponent(id)}.json`).then((response) => {
      if (!response.ok) throw new Error(`Could not load ${id}`);
      return response.json() as Promise<CampPlan>;
    });
    plan.catch(() => plans.delete(id));
    plans.set(id, plan);
  }
  return plan;
}

export const NEEDS: { id: Need; label: string }[] = [
  { id: "tent", label: "Tent" }, { id: "rv", label: "RV" }, { id: "shade", label: "Shade" }, { id: "electric", label: "Power" }, { id: "campfire", label: "Campfire" }, { id: "pets", label: "Dog" }, { id: "accessible", label: "Accessible" },
];
const MEETS: Record<Need, (site: Campsite) => boolean> = {
  tent: ({ kind }) => ["any", "tent", "walk_in", "group"].includes(kind), rv: ({ kind }) => ["any", "rv"].includes(kind),
  shade: ({ shade }) => shade === "yes", electric: ({ electric }) => electric === "yes", campfire: ({ campfire }) => campfire === "yes", pets: ({ pets }) => pets === "yes", accessible: ({ accessible }) => accessible,
};
export const fits = (site: Campsite, needs: ReadonlySet<Need>) => [...needs].every((need) => MEETS[need](site));
/** The needs that tell this campground's sites apart. What all of them have, or none, is no choice. */
export const choicesAt = ({ sites }: CampPlan) => NEEDS.filter(({ id }) => { const n = sites.filter(MEETS[id]).length; return n > 0 && n < sites.length; });

/** The days ahead that are worth drawing for a campground: from when its first nights go. */
export function farthest({ months }: CampPlan): number {
  const first = DAYS_AHEAD.findIndex((_, i) => Object.values(months).some(({ gone }) => gone[i]! > 3));
  return Math.max(30, DAYS_AHEAD[Math.max(0, first - 1)] ?? 30);
}
/** From 0, far ahead, to 1, the day itself. The last weeks get more room, because more happens in them. */
export const placeOf = (days: number, far: number) => 1 - Math.sqrt(Math.min(days, far) / far);
export const daysAt = (place: number, far: number) => (1 - place) ** 2 * far;

/** Percent of the nights that were taken this many days ahead. */
export function goneBy({ gone }: Pick<CampMonth, "gone">, days: number): number {
  const i = DAYS_AHEAD.findIndex((day) => day <= days);
  if (i <= 0) return gone[i < 0 ? gone.length - 1 : 0]!;
  const part = (DAYS_AHEAD[i - 1]! - days) / (DAYS_AHEAD[i - 1]! - DAYS_AHEAD[i]!);
  return gone[i - 1]! + (gone[i]! - gone[i - 1]!) * part;
}

/** How early a site goes, compared with the others: the hardest to get first. */
const harder = (month: number) => (a: Campsite, b: Campsite) => {
  const [x, y] = [a.months[month]!, b.months[month]!];
  return (y[2] ?? -1) - (x[2] ?? -1) || y[1] / y[0] - x[1] / x[0] || x[3] - y[3];
};

/**
 * When each site's light goes on, in days ahead. The sites take their turn from
 * the hardest to get to the easiest, and at every moment as many are lit as
 * there were nights taken. Null for a site that stayed free, and no entry for
 * one that could not be booked that month.
 */
export function lightsOf(plan: CampPlan, month: number): Map<string, number | null> {
  const booked = plan.months[month];
  if (!booked) return new Map();
  const sites = plan.sites.filter((site) => site.months[month]).toSorted(harder(month));
  return new Map(sites.map(({ id }, i) => {
    const share = ((i + 0.5) / sites.length) * 100;
    const at = booked.gone.findIndex((gone) => gone >= share);
    if (at < 0) return [id, null];
    if (at === 0) return [id, DAYS_AHEAD[0]];
    const part = (share - booked.gone[at - 1]!) / (booked.gone[at]! - booked.gone[at - 1]!);
    return [id, DAYS_AHEAD[at - 1]! + (DAYS_AHEAD[at]! - DAYS_AHEAD[at - 1]!) * part];
  }));
}
/** The sites that are easiest to get, among those that suit. Accessible ones are kept for people who need them, so they are named only when asked for. */
export const bestOf = (plan: CampPlan, month: number, needs: ReadonlySet<Need>) => plan.sites.filter((site) => site.reservable && site.months[month] && (needs.has("accessible") || !site.accessible) && fits(site, needs)).toSorted(harder(month)).reverse();

/** "5 months", "3 weeks", "2 days". */
export function aheadName(days: number): string {
  const [n, one] = days >= 50 ? [Math.round(days / 30.4), "month"] : days >= 12 ? [Math.round(days / 7), "week"] : [Math.round(days), "day"];
  return `${n} ${one}${n === 1 ? "" : "s"}`;
}
/** What last year says about one site in one month. */
export function chanceOf(site: Pick<Campsite, "months">, month: number): string | null {
  const last = site.months[month];
  if (!last) return null;
  const [open, taken, ahead] = last;
  if (ahead === null) return `Free ${open - taken} of ${open} nights`;
  return ahead < 1 ? "Goes on the day" : `Goes ${aheadName(ahead)} ahead`;
}

/** When to book for a month, from how early its nights went last year: "Book by early March". Null when that day is past. */
export function bookBy(ahead: number, month: number, now: Date): string | null {
  const day = new Date(now.getFullYear() + (month < now.getMonth() + 1 ? 1 : 0), month - 1, 1);
  day.setDate(day.getDate() - ahead);
  if (day <= now) return null;
  return `Book by ${day.getDate() <= 10 ? "early" : day.getDate() <= 20 ? "mid" : "late"} ${MONTHS[day.getMonth()]}`;
}
/** What to do to get one of the helper's picks. Nights that go in the last days need no plan, only luck. */
export function adviceOf(camp: Camp, site: HelperPick["site"], month: number | null, now = new Date()): string {
  if (!month) return "";
  const last = site?.months[month];
  if (site && !last) return "No bookings last year";
  const taken = camp.taken[month - 1] ?? null;
  const [ahead, again] = last ? [last[2], last[3] > 0] : [camp.half[month - 1] ?? null, true];
  // The same words as elsewhere on the page, but here nothing else says that they are about last year.
  if (last ? ahead === null : taken !== null && (taken < 60 || ahead === null)) return last ? `Free ${last[0] - last[1]} of ${last[0]} nights last year` : `${100 - taken!}% free last year`;
  if (ahead === null || ahead < 12) return last ? chanceOf({ months: { [month]: last } }, month)! : rowNote(camp, month);
  return bookBy(ahead, month, now) ?? (again ? "Look for cancellations" : `Goes ${aheadName(ahead)} ahead`);
}

/** Campgrounds with the most room in a month. */
export const roomiest = (camps: Camp[], month: number) => camps.filter(({ taken, sites, open }) => taken[month - 1] !== null && taken[month - 1]! < 90 && (sites ?? 0) >= 10 && ["open", "part"].includes(open[month - 1]!)).toSorted((a, b) => a.taken[month - 1]! - b.taken[month - 1]!);
export const isOpen = (camp: Camp, month: number | null) => month === null || ["open", "part"].includes(camp.open[month - 1]!) || camp.taken[month - 1] !== null;

export const siteLink = (id: string) => `https://www.recreation.gov/camping/campsites/${id}`;

export const siteName = ({ name, loop }: Pick<Campsite, "name" | "loop">) => `${/^\d/.test(name) ? "Site " : ""}${name}${loop && /loop|^[A-Z]$/i.test(loop) ? `, ${/loop/i.test(loop) ? loop : `Loop ${loop}`}` : ""}`;
export function rowNote(camp: Camp, month: number | null): string {
  if (!month) return camp.sites ? count(camp.sites, "site") : "";
  if (!isOpen(camp, month)) return camp.open[month - 1] === "unknown" ? "Ask the park" : "Closed";
  const [taken, half] = [camp.taken[month - 1], camp.half[month - 1]];
  if (taken === null || taken === undefined) return webLink(camp.book) ? "Open" : "First come, first served";
  return half === null || half === undefined || taken < 60 ? `${100 - taken}% free` : half < 1 ? "Half gone on the day" : `Half gone ${aheadName(half)} ahead`;
}

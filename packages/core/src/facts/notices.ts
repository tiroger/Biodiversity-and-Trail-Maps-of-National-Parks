import type { NpsAlert } from "./nps.ts";

/** A closure, danger or other notice from a park. */
export type Notice = { alert_id: string; category: string; title: string; description: string; url: string | null };
/** Today's notices, listed by NPS park code. Sequoia and Kings Canyon share one. */
export type LiveNotices = { checked_at: string; parks: Record<string, Notice[]> };

const URGENCY = ["Danger", "Park Closure", "Caution"];
const rank = ({ category }: Notice) => (URGENCY.indexOf(category) + 1 || URGENCY.length + 1);
export const byUrgency = (a: Notice, b: Notice) => rank(a) - rank(b) || (a.title < b.title ? -1 : a.title > b.title ? 1 : 0);

export const toNotice = (alert: NpsAlert): Notice =>
  ({ alert_id: alert.id.toLowerCase(), category: alert.category, title: alert.title, description: alert.description, url: alert.url || null });

/** Every code is listed, so "no notices" is not confused with "not checked". */
export function liveNotices(codes: string[], alerts: NpsAlert[], checkedAt: Date): LiveNotices {
  return {
    checked_at: checkedAt.toISOString(),
    parks: Object.fromEntries(codes.map((code) => [code, alerts.filter((alert) => alert.parkCode === code).map(toNotice).sort(byUrgency)])),
  };
}

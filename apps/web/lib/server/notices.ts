import "server-only";

import { type LiveNotices, liveNotices } from "@parks/core/notices";
import { fetchAlerts } from "@parks/core/nps";

const HOUR = 3_600_000;

export const checkNotices = async (codes: string[], key: string): Promise<LiveNotices> => liveNotices(codes, await fetchAlerts(codes, key), new Date());

let last: LiveNotices | undefined;
let checking: Promise<LiveNotices> | undefined;
/** For the site at home: asks NPS at most once an hour, and keeps the last answer when NPS does not reply. */
export async function noticesNow(codes: string[], key: string, now = Date.now()): Promise<LiveNotices> {
  if (last && now - Date.parse(last.checked_at) < HOUR) return last;
  checking ??= checkNotices(codes, key).finally(() => { checking = undefined; });
  try {
    last = await checking;
  } catch (error) {
    if (!last) throw error;
    console.error("[notices]", error);
  }
  return last;
}

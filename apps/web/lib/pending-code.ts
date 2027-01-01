/**
 * The sign-in that waits for its code. A phone often drops this page while
 * someone looks for the email, and loads it again when they come back.
 */
const KEY = "park-sign-in";
/** A code lasts this long. */
const LASTS = 10 * 60_000;
export type PendingCode = { email: string; sent: "email" | "terminal" };

export const pendingCode = {
  get(): PendingCode | null {
    try {
      const { email, sent, at } = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<PendingCode> & { at?: number };
      if (email && sent && at && Math.abs(Date.now() - at) < LASTS) return { email, sent };
      localStorage.removeItem(KEY);
    } catch { /* Then the sign-in starts again. */ }
    return null;
  },
  keep(pending: PendingCode) { try { localStorage.setItem(KEY, JSON.stringify({ ...pending, at: Date.now() })); } catch { /* It is only forgotten if the page is loaded again. */ } },
  forget() { try { localStorage.removeItem(KEY); } catch { /* Nothing was kept. */ } },
};

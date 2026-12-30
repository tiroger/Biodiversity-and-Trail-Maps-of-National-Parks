import "server-only";

import { cookies } from "next/headers";
import type { z } from "zod";

import { type Adult, type FamilyHome, familyHome, type Tickets } from "./family";

const PASS = "family-pass";
const RENEW = "family-renew";
const CODE = "family-code";
const YEAR = 365 * 24 * 60 * 60;
const LONGEST = 500_000;

const answer = (body: object, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
export { answer };

/** Cookies that page scripts cannot read, sent only to this site's own requests. */
async function keep(home: FamilyHome, name: string, value: string, maxAge: number) {
  (await cookies()).set(name, value, { httpOnly: true, secure: home.secure, sameSite: "strict", path: "/api", maxAge });
}
export const keepTickets = async (home: FamilyHome, { pass, renew }: Tickets) => { await keep(home, PASS, pass, YEAR); await keep(home, RENEW, renew, YEAR); };
export const dropTickets = async (home: FamilyHome) => { await keep(home, PASS, "", 0); await keep(home, RENEW, "", 0); };
export const keepCodeRequest = (home: FamilyHome, request: string) => keep(home, CODE, request, request ? 15 * 60 : 0);
export const codeRequest = async () => (await cookies()).get(CODE)?.value;
export const renewTicket = async () => (await cookies()).get(RENEW)?.value;

export async function signedIn(home: FamilyHome): Promise<Adult | null> {
  const jar = await cookies();
  const pass = jar.get(PASS)?.value;
  const adult = pass ? await home.who(pass) : null;
  if (adult) return adult;
  const renew = jar.get(RENEW)?.value;
  if (!renew) return null;
  const tickets = await home.renew(renew);
  const known = tickets && await home.who(tickets.pass);
  if (known) await keepTickets(home, tickets);
  else await dropTickets(home);
  return known;
}

/**
 * Reads a request that changes something. Other sites cannot send one: they do
 * not get the cookies, and a browser asks us before it sends them JSON.
 */
export async function readBody<T>(request: Request, shape: z.ZodType<T>): Promise<T | null> {
  const site = request.headers.get("sec-fetch-site");
  if ((site && site !== "same-origin") || !request.headers.get("content-type")?.startsWith("application/json")) return null;
  if (Number(request.headers.get("content-length") ?? 0) > LONGEST) return null;
  const text = await request.text();
  if (text.length > LONGEST) return null;
  try {
    return shape.parse(JSON.parse(text));
  } catch {
    return null;
  }
}

/** Runs a route for a site that has family accounts, and turns a surprise into an answer the page understands. */
export async function atHome(run: (home: FamilyHome) => Promise<Response>): Promise<Response> {
  try {
    const home = await familyHome();
    return home ? await run(home) : answer({ account: "off" });
  } catch (error) {
    console.error("[family]", error);
    return answer({ error: "unavailable" }, 503);
  }
}

const recent = new Map<string, number[]>();
/** Allows so many tries in 15 minutes. Each server counts its own, so this slows guessing and Cognito's own limits do the rest. */
export function allowed(what: string, tries: number, now = Date.now()): boolean {
  const since = now - 15 * 60_000;
  if (recent.size > 1000) for (const [key, times] of recent) if (times.at(-1)! < since) recent.delete(key);
  const times = (recent.get(what) ?? []).filter((time) => time > since);
  if (times.length < tries) times.push(now);
  else return false;
  recent.set(what, times);
  return true;
}

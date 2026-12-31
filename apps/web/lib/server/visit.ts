import "server-only";

import type { z } from "zod";

import type { Adult, FamilyHome, PhotoPass, Tickets } from "./family";
import { PASS_COOKIES } from "./photo-pass";

const PASS = "family-pass";
const RENEW = "family-renew";
const CODE = "family-code";
const YEAR = 365 * 24 * 60 * 60;
const LONGEST = 500_000;

/** One request to the family's server, and the cookies its answer will set. It uses only web standards, so it runs in Next.js and in AWS Lambda. */
export class Visit {
  readonly #jar: Map<string, string>;
  readonly #set = new Map<string, string>();
  #forget = false;

  constructor(readonly request: Request, readonly home: FamilyHome) {
    this.#jar = new Map((request.headers.get("cookie") ?? "").split(";").map((pair) => {
      const [name = "", ...value] = pair.trim().split("=");
      return [name, value.join("=")];
    }));
  }

  /** Cookies that page scripts cannot read, sent only to this site's own requests. */
  #keep(name: string, value: string, maxAge: number, path = "/api") {
    if (!/^[\w.~+/=-]*$/.test(value)) throw new Error(`${name} cannot be kept in a cookie`);
    this.#set.set(name, `${name}=${value}; Path=${path}; Max-Age=${maxAge}; HttpOnly; SameSite=Strict${this.home.secure ? "; Secure" : ""}`);
  }
  keepTickets({ pass, renew }: Tickets) { this.#keep(PASS, pass, YEAR); this.#keep(RENEW, renew, YEAR); }
  dropTickets() { this.#keep(PASS, "", 0); this.#keep(RENEW, "", 0); }
  /** CloudFront reads these, and only the photos' own folder gets them. */
  keepPhotoPass({ cookies, seconds }: PhotoPass) { for (const [name, value] of Object.entries(cookies)) this.#keep(name, value, seconds, "/photos"); }
  dropPhotoPass() { if (this.home.secure) for (const name of PASS_COOKIES) this.#keep(name, "", 0, "/photos"); }
  keepCodeRequest(request: string) { this.#keep(CODE, request, request ? 15 * 60 : 0); }
  get codeRequest() { return this.#jar.get(CODE); }
  get renewTicket() { return this.#jar.get(RENEW); }

  async signedIn(): Promise<Adult | null> {
    const pass = this.#jar.get(PASS);
    const adult = pass ? await this.home.who(pass) : null;
    if (adult) return adult;
    if (!this.renewTicket) return null;
    const tickets = await this.home.renew(this.renewTicket);
    const known = tickets && await this.home.who(tickets.pass);
    if (known) this.keepTickets(tickets);
    else this.dropTickets();
    return known;
  }

  /**
   * Reads a request that changes something. Other sites cannot send one: they do
   * not get the cookies, and a browser asks us before it sends them JSON.
   */
  async read<T>(shape: z.ZodType<T>): Promise<T | null> {
    const { headers } = this.request;
    const site = headers.get("sec-fetch-site");
    if ((site && site !== "same-origin") || !headers.get("content-type")?.startsWith("application/json")) return null;
    if (Number(headers.get("content-length") ?? 0) > LONGEST) return null;
    const text = await this.request.text();
    if (text.length > LONGEST) return null;
    try {
      return shape.parse(JSON.parse(text));
    } catch {
      return null;
    }
  }

  /** Asks the browser to drop the family's pictures it still has. Only works over https. */
  forgetPictures() { this.#forget = true; }

  #headers(more: Record<string, string>) {
    const headers = new Headers(more);
    for (const cookie of this.#set.values()) headers.append("Set-Cookie", cookie);
    return headers;
  }
  answer(body: object, status = 200): Response {
    return Response.json(body, { status, headers: this.#headers({ "Cache-Control": "private, no-store", ...(this.#forget && { "Clear-Site-Data": '"cache"' }) }) });
  }
  /** A picture never changes, so this browser may keep it for a week. Nothing between here and there may. */
  picture(bytes: Uint8Array<ArrayBuffer>): Response {
    return new Response(bytes, { headers: this.#headers({
      "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=604800, immutable", "Cross-Origin-Resource-Policy": "same-origin", "X-Content-Type-Options": "nosniff",
    }) });
  }
}

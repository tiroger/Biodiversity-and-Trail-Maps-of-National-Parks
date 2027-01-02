import "server-only";

import { PhotoId, PICTURE_SIZES, SHARED_TYPES, SharedRecord } from "@parks/core/records";
import type { Change } from "@parks/core/sync";
import { z } from "zod";

import { Question } from "../helper-answer";
import { LookAt } from "../photo-answer";
import { familyHome } from "./family";
import { askHelper, helperIsOn, MOST_IN_A_DAY } from "./helper";
import { lookerIsOn, lookAt, MOST_PHOTOS_IN_A_DAY, wakeLooker } from "./looker";
import { Visit } from "./visit";

const email = z.email().max(200).transform((address) => address.toLowerCase());
const AskForCode = z.object({ email });
const SignIn = z.object({ email, code: z.string().regex(/^\d{6,8}$/) });
const SignOut = z.object({ everywhere: z.boolean() });
const LeaveOut = z.object({ leave_out: z.array(PhotoId).min(1).max(1000) });
const Picture = z.object({ id: PhotoId, size: z.enum(PICTURE_SIZES) });
const Remove = z.object({ remove: z.object({ type: z.enum(SHARED_TYPES), id: z.string().min(1).max(80) }) });
const Save = z.object({ save: SharedRecord });
const Changes = z.object({ changes: z.array(z.union([z.object({ save: z.looseObject({ type: z.string(), id: z.string() }) }), Remove])).max(100) });

const recent = new Map<string, number[]>();
/** Allows so many tries in 15 minutes. Each server counts its own, so this slows guessing and Cognito's own limits do the rest. */
function allowed(what: string, tries: number, now = Date.now()): boolean {
  const since = now - 15 * 60_000;
  if (recent.size > 1000) for (const [key, times] of recent) if (times.at(-1)! < since) recent.delete(key);
  const times = (recent.get(what) ?? []).filter((time) => time > since);
  if (times.length >= tries) return false;
  recent.set(what, [...times, now]);
  return true;
}

const ROUTES: Record<string, (visit: Visit) => Promise<Response>> = {
  /** Sends a sign-in code. The answer is the same whether or not the address belongs to a family. */
  async "POST /api/account/code"(visit) {
    const asked = await visit.read(AskForCode);
    if (!asked) return visit.answer({ error: "email" }, 400);
    if (!allowed(`send ${asked.email}`, 5) || !allowed("send", 60)) return visit.answer({ error: "wait" }, 429);
    visit.keepCodeRequest(await visit.home.sendCode(asked.email));
    return visit.answer({ codesBy: visit.home.codesBy });
  },

  async "POST /api/account"(visit) {
    const given = await visit.read(SignIn);
    if (!given || !visit.codeRequest) return visit.answer({ error: "code" }, 400);
    if (!allowed(`check ${given.email}`, 10)) return visit.answer({ error: "wait" }, 429);
    const tickets = await visit.home.checkCode(given.email, visit.codeRequest, given.code);
    if (!tickets) return visit.answer({ error: "code" }, 400);
    if (!await visit.home.who(tickets.pass)) return visit.answer({ error: "family" }, 403);
    visit.keepTickets(tickets);
    visit.keepCodeRequest("");
    return visit.answer({ account: "in" });
  },

  async "DELETE /api/account"(visit) {
    const asked = await visit.read(SignOut);
    if (!asked) return visit.answer({ error: "request" }, 400);
    if (visit.renewTicket) await visit.home.signOut(visit.renewTicket, asked.everywhere);
    visit.dropTickets();
    visit.dropPhotoPass();
    visit.forgetPictures();
    return visit.answer({ account: "out" });
  },

  /** The family's journal, for a device where an adult has signed in. */
  async "GET /api/journal"(visit) {
    const adult = await visit.signedIn();
    const can = { ...(helperIsOn() && { helper: true }), ...(lookerIsOn() && { looker: true }) };
    return visit.answer(adult ? { account: "in", records: await visit.home.read(adult.familyId), ...can } : { account: "out", ...can });
  },

  /** Saves changes. One that makes no sense is refused by name, so it cannot hold up the others. */
  async "POST /api/journal"(visit) {
    const adult = await visit.signedIn();
    if (!adult) return visit.answer({ account: "out" });
    const sent = await visit.read(Changes);
    if (!sent) return visit.answer({ error: "changes" }, 400);
    const good: Change[] = [];
    const refused: string[] = [];
    for (const change of sent.changes) {
      if ("remove" in change) { good.push(change); continue; }
      const read = Save.safeParse(change);
      if (!read.success) { refused.push(`${change.save.type}#${change.save.id}`); continue; }
      const { save } = read.data;
      // Who can sign in is decided where the accounts are, never by a browser.
      good.push({ save: save.type === "member" ? { ...save, login_id: null } : save });
    }
    await visit.home.write(adult.familyId, good);
    return visit.answer({ account: "in", refused });
  },

  /** The family's photos on this site. `photos` is null where none are kept. `folder` is where the pictures are, if not in this server. */
  async "GET /api/album"(visit) {
    const adult = await visit.signedIn();
    if (!adult) return visit.answer({ account: "out" });
    const album = visit.home.album(adult.familyId);
    const [photos, pass] = await Promise.all([album?.list(), album?.pass?.()]);
    if (pass) visit.keepPhotoPass(pass);
    return visit.answer({ account: "in", photos: photos ?? null, folder: pass?.folder });
  },

  async "POST /api/album"(visit) {
    const adult = await visit.signedIn();
    if (!adult) return visit.answer({ account: "out" });
    const sent = await visit.read(LeaveOut);
    if (!sent) return visit.answer({ error: "photos" }, 400);
    await visit.home.album(adult.familyId)?.leaveOut(sent.leave_out);
    return visit.answer({ account: "in" });
  },

  /** Asks Claude about the parks. Claude gets the question and the public park facts, and nothing about the family. */
  async "POST /api/ask"(visit) {
    if (!helperIsOn()) return visit.answer({ error: "off" }, 400);
    const adult = await visit.signedIn();
    if (!adult) return visit.answer({ account: "out" });
    const asked = await visit.read(Question);
    if (!asked) return visit.answer({ error: "question" }, 400);
    if (!await visit.home.mayAsk(adult.familyId, MOST_IN_A_DAY)) return visit.answer({ error: "wait" }, 429);
    return visit.answer({ account: "in", answer: await askHelper(asked) });
  },

  /** Starts the model, so it is awake when the photo comes. */
  async "POST /api/look/wake"(visit) {
    if (!lookerIsOn()) return visit.answer({ error: "off" }, 400);
    const adult = await visit.signedIn();
    if (!adult) return visit.answer({ account: "out" });
    if (!await visit.read(z.object({})) || !allowed(`wake ${adult.familyId}`, 20)) return visit.answer({ account: "in" });
    await wakeLooker();
    return visit.answer({ account: "in" });
  },

  /** Names what is in a photo. The family's own AWS account does that, and keeps neither the photo nor the answer. */
  async "POST /api/look"(visit) {
    if (!lookerIsOn()) return visit.answer({ error: "off" }, 400);
    const adult = await visit.signedIn();
    if (!adult) return visit.answer({ account: "out" });
    const asked = await visit.read(LookAt);
    if (!asked) return visit.answer({ error: "photo" }, 400);
    // Waiting for the model to wake takes a few tries, and they count as one photo.
    if (!(asked.again ? allowed(`look again ${adult.familyId}`, 120) : await visit.home.mayAsk(adult.familyId, MOST_PHOTOS_IN_A_DAY, "looked"))) return visit.answer({ error: "wait" }, 429);
    return visit.answer({ account: "in", ...await lookAt(asked) });
  },

  /** One picture, only for a device where an adult has signed in. */
  async "GET /api/picture"(visit) {
    const asked = Picture.safeParse(Object.fromEntries(new URL(visit.request.url).searchParams));
    if (!asked.success) return visit.answer({ error: "request" }, 400);
    const adult = await visit.signedIn();
    if (!adult) return visit.answer({ account: "out" }, 401);
    const picture = await visit.home.album(adult.familyId)?.picture(asked.data.id, asked.data.size);
    return picture ? visit.picture(picture) : visit.answer({ error: "gone" }, 410);
  },
};

const plain = (body: object, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

/** Answers every request to `/api`, at home and on AWS. Never with a 404, which on AWS would become the page for a missing page. */
export async function api(request: Request): Promise<Response> {
  try {
    const route = ROUTES[`${request.method} ${new URL(request.url).pathname}`];
    if (!route) return plain({ error: "request" }, 400);
    const home = await familyHome();
    return home ? await route(new Visit(request, home)) : plain({ account: "off" });
  } catch (error) {
    console.error("[family]", error);
    return plain({ error: "unavailable" }, 503);
  }
}

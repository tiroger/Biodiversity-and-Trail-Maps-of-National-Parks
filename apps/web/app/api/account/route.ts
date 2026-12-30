import { z } from "zod";

import { allowed, answer, atHome, codeRequest, dropTickets, keepCodeRequest, keepTickets, readBody, renewTicket } from "@/lib/server/requests";

const SignIn = z.object({ email: z.email().max(200).transform((email) => email.toLowerCase()), code: z.string().regex(/^\d{6,8}$/) });
const SignOut = z.object({ everywhere: z.boolean() });

export const POST = (request: Request) => atHome(async (home) => {
  const given = await readBody(request, SignIn);
  const asked = await codeRequest();
  if (!given || !asked) return answer({ error: "code" }, 400);
  if (!allowed(`check ${given.email}`, 10)) return answer({ error: "wait" }, 429);
  const tickets = await home.checkCode(given.email, asked, given.code);
  if (!tickets) return answer({ error: "code" }, 400);
  if (!await home.who(tickets.pass)) return answer({ error: "family" }, 403);
  await keepTickets(home, tickets);
  await keepCodeRequest(home, "");
  return answer({ account: "in" });
});

export const DELETE = (request: Request) => atHome(async (home) => {
  const asked = await readBody(request, SignOut);
  if (!asked) return answer({ error: "request" }, 400);
  const renew = await renewTicket();
  if (renew) await home.signOut(renew, asked.everywhere);
  await dropTickets(home);
  return answer({ account: "out" });
});

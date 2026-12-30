import { z } from "zod";

import { allowed, answer, atHome, keepCodeRequest, readBody } from "@/lib/server/requests";

const Ask = z.object({ email: z.email().max(200).transform((email) => email.toLowerCase()) });

/** Sends a sign-in code. The answer is the same whether or not the address belongs to a family. */
export const POST = (request: Request) => atHome(async (home) => {
  const asked = await readBody(request, Ask);
  if (!asked) return answer({ error: "email" }, 400);
  if (!allowed(`send ${asked.email}`, 5) || !allowed("send", 60)) return answer({ error: "wait" }, 429);
  await keepCodeRequest(home, await home.sendCode(asked.email));
  return answer({ codesBy: home.codesBy });
});

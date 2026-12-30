import { SHARED_TYPES, SharedRecord } from "@parks/core/records";
import type { Change } from "@parks/core/sync";
import { z } from "zod";

import { answer, atHome, readBody, signedIn } from "@/lib/server/requests";

export const dynamic = "force-dynamic";

const Remove = z.object({ remove: z.object({ type: z.enum(SHARED_TYPES), id: z.string().min(1).max(80) }) });
const Save = z.object({ save: SharedRecord });
const Changes = z.object({ changes: z.array(z.union([z.object({ save: z.looseObject({ type: z.string(), id: z.string() }) }), Remove])).max(100) });

/** The family's journal, for a device where an adult has signed in. */
export const GET = () => atHome(async (home) => {
  const adult = await signedIn(home);
  return answer(adult ? { account: "in", records: await home.read(adult.familyId) } : { account: "out" });
});

/** Saves changes. One that makes no sense is refused by name, so it cannot hold up the others. */
export const POST = (request: Request) => atHome(async (home) => {
  const adult = await signedIn(home);
  if (!adult) return answer({ account: "out" });
  const sent = await readBody(request, Changes);
  if (!sent) return answer({ error: "changes" }, 400);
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
  await home.write(adult.familyId, good);
  return answer({ account: "in", refused });
});

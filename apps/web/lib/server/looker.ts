import "server-only";

import { type AskedSpecies, askedSpecies } from "@parks/core/asked";
import { z } from "zod";

import type { LookAt, LookReply } from "../photo-answer";
import { helperFacts } from "./helper";

/** Photos one family can have named in a day. Each costs far less than a cent. */
export const MOST_PHOTOS_IN_A_DAY = 60;
/** API Gateway gives up after 30 seconds, and the model may need longer to wake. */
const PATIENCE = 22_000;

/** On AWS the model is a SageMaker endpoint that Terraform made. At home it can run on the same computer: models/species/serve.py. */
export const lookerIsOn = () => Boolean(process.env.LOOK_ENDPOINT || process.env.LOOK_URL);

const Guesses = z.object({ sure: z.boolean(), guesses: z.array(z.object({ id: z.string().max(200), sureness: z.number() })).max(10) });
type Reply = { waking: true } | { body: string | null };

async function askModel({ photo, park }: LookAt): Promise<Reply> {
  const signal = AbortSignal.timeout(PATIENCE);
  const body = JSON.stringify({ photo, park });
  try {
    if (process.env.LOOK_URL) {
      const response = await fetch(process.env.LOOK_URL, { method: "POST", body, signal });
      return { body: response.ok ? await response.text() : null };
    }
    const { InvokeEndpointCommand, SageMakerRuntimeClient } = await import("@aws-sdk/client-sagemaker-runtime");
    const { Body } = await new SageMakerRuntimeClient({ maxAttempts: 1 }).send(new InvokeEndpointCommand({
      EndpointName: process.env.LOOK_ENDPOINT, ContentType: "application/json", Accept: "application/json", Body: body,
    }), { abortSignal: signal });
    return { body: new TextDecoder().decode(Body) };
  } catch (error) {
    const { name, OriginalStatusCode: status } = error as { name?: string; OriginalStatusCode?: number };
    if (signal.aborted || ["ThrottlingException", "ServiceUnavailable", "ServiceUnavailableException", "ModelNotReadyException"].includes(name ?? "")) return { waking: true };
    // The model itself refused: this is no photo it can read.
    if (name === "ModelError" && status && status < 500) return { body: null };
    // It started too slowly for AWS. It is there for the next try.
    if (name === "ModelError") { console.error("[look] the model did not answer", status); return { waking: true }; }
    throw error;
  }
}

export async function lookAt(asked: LookAt): Promise<LookReply> {
  const [reply, db] = await Promise.all([askModel(asked), helperFacts()]);
  if ("waking" in reply) return reply;
  if (reply.body === null) return { looked: null };
  const { sure, guesses } = Guesses.parse(JSON.parse(reply.body));
  const species = guesses.map(({ id }) => askedSpecies(db, id)).filter((entry): entry is AskedSpecies => entry !== null);
  return { looked: species.length ? { sure: sure && species[0]!.id === guesses[0]!.id, species } : null };
}

/** The smallest photo there is. */
const DOT = "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////2wBDAf//////////////////////////////////////////////////////////////////////////////////////wAARCAAQABADASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAP/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFAEBAAAAAAAAAAAAAAAAAAAAAP/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AJgA/9k=";
/** Any photo starts the model. What it says about this one does not matter. */
export async function wakeLooker(): Promise<void> {
  await askModel({ photo: DOT, park: null }).catch((error: unknown) => console.error("[look] could not wake", (error as Error).name));
}

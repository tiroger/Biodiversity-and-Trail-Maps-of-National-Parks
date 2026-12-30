import "server-only";

import type { JournalRecord } from "@parks/core/journal";
import type { Change } from "@parks/core/sync";

/** A signed-in adult. Children have profiles in the journal and never sign in. */
export type Adult = { loginId: string; familyId: string };
/** `pass` proves who someone is for a short time. `renew` gets a new one. */
export type Tickets = { pass: string; renew: string };

/** Where the family's accounts and journal are kept: AWS, or a file on the computer at home. */
export type FamilyHome = {
  /** How a sign-in code reaches an adult. */
  codesBy: "email" | "terminal";
  /** Whether cookies may only travel over https. */
  secure: boolean;
  /** Sends a code, and returns what is needed to check it. Never says whether the address is known. */
  sendCode(email: string): Promise<string>;
  /** Null when the code is wrong or too old. */
  checkCode(email: string, request: string, code: string): Promise<Tickets | null>;
  /** These return null only when the ticket is no longer good. Anything else that goes wrong is thrown. */
  who(pass: string): Promise<Adult | null>;
  renew(renew: string): Promise<Tickets | null>;
  signOut(renew: string, everywhere: boolean): Promise<void>;
  read(familyId: string): Promise<JournalRecord[]>;
  write(familyId: string, changes: Change[]): Promise<void>;
};

let home: Promise<FamilyHome> | undefined;

/** Null when this site has no family accounts, and journals stay in the browser. */
export async function familyHome(): Promise<FamilyHome | null> {
  const { FAMILY_TABLE, FAMILY_USER_POOL, FAMILY_CLIENT, FAMILY_FILE } = process.env;
  if (FAMILY_TABLE && FAMILY_USER_POOL && FAMILY_CLIENT) {
    home ??= import("./aws").then(({ awsHome }) => awsHome({ table: FAMILY_TABLE, userPool: FAMILY_USER_POOL, client: FAMILY_CLIENT }));
  } else if (FAMILY_FILE) {
    home ??= import("./at-home").then(({ fileHome }) => fileHome(FAMILY_FILE));
  } else {
    return null;
  }
  return home;
}

import "server-only";

import type { LoosePhoto } from "@parks/core/album";
import type { JournalRecord } from "@parks/core/journal";
import type { PictureSize } from "@parks/core/records";
import type { Change } from "@parks/core/sync";

/** A signed-in adult. Children have profiles in the journal and never sign in. */
export type Adult = { loginId: string; familyId: string };
/** `pass` proves who someone is for a short time. `renew` gets a new one. */
export type Tickets = { pass: string; renew: string };

/** The copies of the family's own photos. Which of them are in the album is in the journal. */
export type Album = {
  list(): Promise<LoosePhoto[]>;
  /** A JPEG, or null if there is no such photo. */
  picture(id: string, size: PictureSize): Promise<Uint8Array<ArrayBuffer> | null>;
  /** Deletes the copies, and remembers not to take them again. */
  leaveOut(ids: string[]): Promise<void>;
  /** Where the pictures are not given by this server but by CloudFront: their folder, and the cookies that open it. */
  pass?(): Promise<PhotoPass>;
};
export type PhotoPass = { folder: string; cookies: Record<string, string>; seconds: number };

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
  /** Counts one question to the helper, or one photo to name, and says whether it is within the day's number. */
  mayAsk(familyId: string, mostInADay: number, what?: "asked" | "looked"): Promise<boolean>;
  /** Null where no photos are kept. */
  album(familyId: string): Album | null;
};

let home: Promise<FamilyHome> | undefined;

/** Null when this site has no family accounts, and journals stay in the browser. */
export async function familyHome(): Promise<FamilyHome | null> {
  const { FAMILY_TABLE, FAMILY_USER_POOL, FAMILY_CLIENT, FAMILY_FILE, PHOTOS_BUCKET, PHOTOS_KEY_ID, PHOTOS_KEY_NAME, SITE_ADDRESS } = process.env;
  if (FAMILY_TABLE && FAMILY_USER_POOL && FAMILY_CLIENT) {
    home ??= import("./aws").then(({ awsHome }) => awsHome({
      table: FAMILY_TABLE, userPool: FAMILY_USER_POOL, client: FAMILY_CLIENT,
      photos: PHOTOS_BUCKET && PHOTOS_KEY_ID && PHOTOS_KEY_NAME && SITE_ADDRESS ? { bucket: PHOTOS_BUCKET, keyId: PHOTOS_KEY_ID, keyName: PHOTOS_KEY_NAME, address: SITE_ADDRESS } : undefined,
    }));
  } else if (FAMILY_FILE) {
    home ??= import("./at-home").then(({ fileHome }) => fileHome(FAMILY_FILE));
  } else {
    return null;
  }
  return home;
}

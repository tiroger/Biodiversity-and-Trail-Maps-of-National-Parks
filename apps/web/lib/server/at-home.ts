import "server-only";

import { createHash, randomBytes, randomInt } from "node:crypto";
import { chmodSync, mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import type { JournalRecord } from "@parks/core/journal";
import { changeKey } from "@parks/core/sync";

import { fileAlbum } from "./album";
import type { FamilyHome } from "./family";

const MINUTE = 60_000;
const YEAR = 365 * 24 * 60 * MINUTE;
const TRIES = 5;
const hash = (text: string) => createHash("sha256").update(text).digest("hex");

/**
 * The family's accounts in one file on this computer, for the home network and
 * for development. Codes are shown in the terminal, so whoever can see it is
 * the adult. There is one family.
 */
export function fileHome(file: string, show: (message: string) => void = console.log, now: () => number = Date.now): FamilyHome {
  if (file !== ":memory:") mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  if (file !== ":memory:") chmodSync(file, 0o600);
  db.exec(`
    PRAGMA busy_timeout = 3000;
    CREATE TABLE IF NOT EXISTS code (request TEXT PRIMARY KEY, email TEXT NOT NULL, code TEXT NOT NULL, tries INTEGER NOT NULL, until INTEGER NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS session (ticket TEXT PRIMARY KEY, login_id TEXT NOT NULL, until INTEGER NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS record (family_id TEXT NOT NULL, key TEXT NOT NULL, record TEXT NOT NULL, PRIMARY KEY (family_id, key)) STRICT;
    CREATE TABLE IF NOT EXISTS asked (family_id TEXT PRIMARY KEY, day TEXT NOT NULL, times INTEGER NOT NULL) STRICT;
  `);
  const album = file === ":memory:" ? null : fileAlbum(path.join(path.dirname(file), "album"));
  const session = (ticket: string) => db.prepare("SELECT login_id FROM session WHERE ticket = ? AND until > ?").get(hash(ticket), now()) as { login_id: string } | undefined;

  return {
    codesBy: "terminal",
    secure: false,
    async sendCode(email) {
      const request = randomBytes(24).toString("base64url");
      const code = String(randomInt(1_000_000)).padStart(6, "0");
      db.prepare("DELETE FROM code WHERE until <= ?").run(now());
      db.prepare("INSERT INTO code VALUES (?, ?, ?, 0, ?)").run(request, hash(email), hash(request + code), now() + 10 * MINUTE);
      show(`\nPark Journal sign-in code for ${email}: ${code}\n`);
      return request;
    },
    async checkCode(email, request, code) {
      const asked = db.prepare("UPDATE code SET tries = tries + 1 WHERE request = ? AND email = ? AND until > ? AND tries < ? RETURNING code").get(request, hash(email), now(), TRIES);
      if (asked?.code !== hash(request + code)) return null;
      db.prepare("DELETE FROM code WHERE request = ?").run(request);
      const ticket = randomBytes(32).toString("base64url");
      db.prepare("DELETE FROM session WHERE until <= ?").run(now());
      db.prepare("INSERT INTO session VALUES (?, ?, ?)").run(hash(ticket), hash(email), now() + YEAR);
      return { pass: ticket, renew: ticket };
    },
    async who(pass) {
      const found = session(pass);
      return found ? { loginId: found.login_id, familyId: "home" } : null;
    },
    async renew(renew) { return session(renew) ? { pass: renew, renew } : null; },
    async signOut(renew, everywhere) {
      const found = session(renew);
      if (everywhere && found) db.prepare("DELETE FROM session WHERE login_id = ?").run(found.login_id);
      else db.prepare("DELETE FROM session WHERE ticket = ?").run(hash(renew));
    },
    async mayAsk(familyId, mostInADay, what = "asked") {
      const day = new Date(now()).toISOString().slice(0, 10);
      return Boolean(db.prepare("INSERT INTO asked VALUES (?, ?, 1) ON CONFLICT DO UPDATE SET times = CASE day WHEN excluded.day THEN times + 1 ELSE 1 END, day = excluded.day WHERE day <> excluded.day OR times < ? RETURNING times").get(what === "asked" ? familyId : `${familyId} ${what}`, day, mostInADay));
    },
    album: () => album,
    async read(familyId) {
      return db.prepare("SELECT record FROM record WHERE family_id = ? ORDER BY key").all(familyId).map((row) => JSON.parse(String(row.record)) as JournalRecord);
    },
    async write(familyId, changes) {
      const save = db.prepare("INSERT INTO record VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET record = excluded.record");
      const remove = db.prepare("DELETE FROM record WHERE family_id = ? AND key = ?");
      db.exec("BEGIN IMMEDIATE");
      try {
        for (const change of changes) {
          if ("save" in change) save.run(familyId, changeKey(change), JSON.stringify(change.save));
          else remove.run(familyId, changeKey(change));
        }
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
  };
}

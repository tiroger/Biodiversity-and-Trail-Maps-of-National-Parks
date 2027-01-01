import { copyFileSync, renameSync, rmSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

/** What the camping tools read. Everything about plants and animals stays behind, which is most of the file. */
const KEPT = ["source", "park", "park_state", "park_profile", "park_fee", "park_activity", "park_month", "campground", "campground_month", "campground_booking", "campsite", "campsite_month", "trail", "stamp_place", "alert", "park_species", "species"];
/** Kept so that the tools find them, but empty. */
const EMPTIED = ["park_species", "species"];

/** A small copy of the facts for the camp helper, which loads it on AWS. */
export function writeCampFacts(facts: string, target: string): void {
  const draft = `${target}.tmp`;
  rmSync(draft, { force: true });
  copyFileSync(facts, draft);
  const db = new DatabaseSync(draft, { enableForeignKeyConstraints: false });
  try {
    const tables = db.prepare("SELECT name, sql FROM sqlite_schema WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY sql LIKE 'CREATE VIRTUAL%' DESC").all() as { name: string; sql: string }[];
    for (const { name } of tables) if (!KEPT.includes(name)) db.exec(`DROP TABLE IF EXISTS "${name}"`);
    for (const name of EMPTIED) db.exec(`DELETE FROM "${name}"`);
    db.exec("VACUUM");
  } finally {
    db.close();
  }
  renameSync(draft, target);
}

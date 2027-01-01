import { copyFileSync, renameSync, rmSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

/** What no tool reads. */
const DROPPED = ["park_boundary"];

/** A smaller copy of the facts for the helper, which loads it on AWS. Only what surely lives in a park comes along. */
export function writeHelperFacts(facts: string, target: string): void {
  const draft = `${target}.tmp`;
  rmSync(draft, { force: true });
  copyFileSync(facts, draft);
  const db = new DatabaseSync(draft, { enableForeignKeyConstraints: false });
  try {
    for (const name of DROPPED) db.exec(`DROP TABLE "${name}"`);
    db.exec("DELETE FROM park_species WHERE presence <> 'present'");
    db.exec("VACUUM");
  } finally {
    db.close();
  }
  renameSync(draft, target);
}

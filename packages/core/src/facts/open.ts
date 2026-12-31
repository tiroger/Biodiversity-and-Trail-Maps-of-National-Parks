import { DatabaseSync } from "node:sqlite";

export function openFacts(path: string): DatabaseSync {
  return new DatabaseSync(path, { readOnly: true });
}

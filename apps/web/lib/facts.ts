import "server-only";
import path from "node:path";
import type { DatabaseSync } from "node:sqlite";

import { lifeParks, parkLife, speciesDate } from "@parks/core/life";
import { openFacts } from "@parks/core/open";
import { parkCards, parkPage } from "@parks/core/site";

/** Every page is built ahead of time from this file. While visitors browse, only the home site's notices read it, for the park codes. */
const FILE = path.join(process.cwd(), "../../data/build/park-facts.sqlite");
let db: DatabaseSync | undefined;
const facts = () => (db ??= openFacts(FILE));
/** SQLite rows have no prototype, and React only passes ordinary objects to the browser. */
const plain = <T>(value: T): T => JSON.parse(JSON.stringify(value));

let cards: ReturnType<typeof parkCards> | undefined;
export const allParks = () => (cards ??= plain(parkCards(facts())));
export const onePark = (id: string) => {
  const card = allParks().find((park) => park.id === id);
  return card ? plain(parkPage(facts(), card)) : null;
};

export const allCodes = () => facts().prepare("SELECT DISTINCT nps_api_code code FROM park").all().map(({ code }) => String(code));

let trees: ReturnType<typeof lifeParks> | undefined;
export const treeParks = () => (trees ??= plain(lifeParks(facts())));
export const listsFrom = () => speciesDate(facts());
export const speciesOf = (id: string) => parkLife(facts(), treeParks(), id);

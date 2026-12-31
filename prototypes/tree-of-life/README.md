# Tree of life

A D3 prototype for children. Each park grows a tree, and every leaf is a species on that park's list.

```bash
npm install
npm run prototype:tree
```

Then open http://localhost:4173/prototypes/tree-of-life/

The site in `apps/web` has replaced this page. Keep it until everyone has moved their finds: "Keep a copy" here, then "Load a copy" on the site's badges page. `packages/core/src/facts/life.ts` prepares its data.

- Photos come from NPS and need the import (`npm run sync:nps`). Without it the page works and shows no photo.
- Species photos need `npm run sync:pictures`. Each is shown with its author and licence, which the licences require.
- **Finds stay in this browser** (`localStorage`), as the same `member`, `visit` and `sighting` records the site will use. "Keep a copy" saves them to a file. That file has nicknames in it: never commit one.
- The badge rules are in `packages/core/src/family/journal.ts`. `npm run build:life` turns them into JavaScript for this page.
- "Read it to me" uses the browser's own voice.
- Branches share the circle by the square root of their size, so small groups stay visible. The counts beside the branch names are the true sizes.
- "On no other park's list" compares common names where there is one, because parks file one animal under different scientific names.
- The lists show what has been recorded by 2019. Do not turn them into "which park has the most insects": only 31 of the 57 parks list any.

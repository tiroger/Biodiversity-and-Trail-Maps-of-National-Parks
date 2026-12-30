# Tree of life

A D3 prototype for children. Each park grows a tree, and every leaf is a species on that park's list.

```bash
npm install
npm run prototype:tree
```

Then open http://localhost:4173/prototypes/tree-of-life/

It will move into `apps/web` when the site exists. `packages/core/src/facts/life.ts` prepares its data.

- Photos come from NPS and need the import (`npm run sync:nps`). Without it the page works and shows no photo.
- "Read it to me" uses the browser's own voice.
- Branches share the circle by the square root of their size, so small groups stay visible. The counts beside the branch names are the true sizes.
- "On no other park's list" compares common names where there is one, because parks file one animal under different scientific names.
- The lists show what has been recorded by 2019. Do not turn them into "which park has the most insects": only 31 of the 57 parks list any.

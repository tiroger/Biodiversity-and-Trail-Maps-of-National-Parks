# Park Journal website

Next.js site for exploring the 64 national parks. Every page is built ahead of time from `data/build/park-facts.sqlite`, so there is no server or database to run.

```bash
npm install
npm run sync:nps          # needs NPS_API_KEY in .env
npm run sync:boundaries   # park outlines, a few seconds
npm run sync:pictures     # species photos, slow the first time, can be stopped and resumed
npm run build:facts
npm run dev               # http://localhost:3000
```

| Page | What it does |
|---|---|
| `/` | All parks on a map, by size or by age, with filters |
| `/parks/[id]` | Notices, fees, campgrounds, things to do, wildlife and photos |
| `/life/[id]` | The park's tree of life, and "I saw it!" |
| `/badges` | Badges, and keeping or loading a copy of the journal |

- **The journal stays in the browser** (`localStorage`, key `park-journal`) until there are logins. `lib/journal.ts` is the only file that saves it. A copy has nicknames in it: never commit one.
- A phone and a computer do not share a journal. Neither do two addresses, so finds made in the prototype have to be moved with "Keep a copy" and "Load a copy".
- `lib/facts.ts` is the only file that reads the database, and it runs only during the build. Run `npm run build:facts` and build again to show new facts.
- Notices are as old as the last `sync:nps`. The page shows that date and links to the park's own page.
- When NPS does not say something, the page says so. Do not turn a gap into a "no" or a "free".
- Park outlines leave out tiny pieces far from the park. Thin and scattered parks show their photo whole (`parkShape` in `lib/layouts.ts`).
- The park maps are from Mapbox and need `MAPBOX_TOKEN` (a public `pk.` token) in the root `.env`, or in the host's settings, when the site is built. Without it the pages work and show no map. Before going live, use a token limited to the site's own address.

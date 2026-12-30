# Park Journal website

Next.js site for exploring the 64 national parks. Every page is built ahead of time from `data/build/park-facts.sqlite`. Only the family sign-in and the shared journal (`app/api`) run on a server.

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

To use it on tablets at home, run `npm run build`, then `npm run start:home`, and open `http://<this computer's name>.local:3000`. Anyone on the same network can open it. Browsers switch some features off on plain `http` addresses, so test there after using a new one.

## The family's journal

A grown-up signs in once on each device with a code. Children have profiles in the journal and never an account. Without signing in, everything works and the journal stays in that browser.

| Settings on the server | Where accounts and the journal are | How a code arrives |
|---|---|---|
| `FAMILY_FILE` (set by `npm run dev` and `npm run start:home`) | One file in `data/family/`, which git ignores | In the terminal where the site was started, so whoever can see it is the grown-up |
| `FAMILY_TABLE`, `FAMILY_USER_POOL`, `FAMILY_CLIENT` | DynamoDB and Cognito, made by `infrastructure/terraform` | By email |
| None | Nowhere: sign-in is hidden | |

- **`lib/journal.ts` is the only file that saves the journal in the browser.** A signed-in device keeps its own copy (`park-family-journal`) with a list of unsent changes, so finds made with no signal are sent later. If two devices change the same record, the last one sent wins. A device's journal from before it signed in stays in `park-journal` until someone adds it to the family's. The rules are in `packages/core/src/family/sync.ts`.
- A device sends changes at once. It fetches other devices' changes when the page opens or comes back into view, and every 2 minutes.
- `lib/server/family.ts` says what a place for accounts must do. `at-home.ts` and `aws.ts` each do it. The sign-in tickets are in cookies that page scripts cannot read.
- "Sign out everywhere" is for a lost phone or tablet. The lost device can keep showing its copy until it is next online.
- Back up `data/family/home.sqlite` if the family uses the site at home. A copy of the journal has nicknames in it: never commit one.
- Two addresses are two different places to a browser, so finds made in the prototype have to be moved with "Keep a copy" and "Load a copy". Explorers with the same nickname are joined together.

## Good to know

- `lib/facts.ts` is the only file that reads the database, and it runs only during the build. Run `npm run build:facts` and build again to show new facts.
- Notices are as old as the last `sync:nps`. The page shows that date and links to the park's own page.
- When NPS does not say something, the page says so. Do not turn a gap into a "no" or a "free".
- Park outlines leave out tiny pieces far from the park. Thin and scattered parks show their photo whole (`parkShape` in `lib/layouts.ts`).
- The park maps are from Mapbox and need `MAPBOX_TOKEN` (a public `pk.` token) in the root `.env`, or in the host's settings, when the site is built. Without it the pages work and show no map. Before going live, use a token limited to the site's own address.
- **Movement uses the browser and React, with no animation library.** A park's photo travels between pages with React's `<ViewTransition>`: both ends share the name `park-photo-<id>`, and only one element on a page may have it. The browser's own Back button does not animate. `lib/grow.ts` moves a photo within a page. Everything stands still for people who ask their device for less motion.
- **Any photo can open full screen**: wrap it in `PhotoButton` (`components/PhotoViewer.tsx`). Give each photo its credit.
- On screens up to 60rem wide the chosen park is a sheet over the map (`components/ChosenPark.tsx`). That width is in the file and in `app/home.css`; change both together.

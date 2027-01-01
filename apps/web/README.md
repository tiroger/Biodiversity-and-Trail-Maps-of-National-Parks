# Park Journal website

Next.js site for exploring the 64 national parks. Every page is built ahead of time from `data/build/park-facts.sqlite`. Only the family sign-in, the shared journal and the live notices need a server. Their code is in `.server.ts` files.

```bash
npm install
npm run sync:nps          # needs NPS_API_KEY in .env
npm run sync:boundaries   # park outlines, a few seconds
npm run sync:species      # species lists, a minute or two
npm run sync:pictures     # species photos, slow the first time, can be stopped and resumed
npm run sync:campsites    # needs RECREATIONS_GOVERNMENT_API_KEY in .env
npm run sync:sounds       # only after a change to data/source/sounds.csv, needs ffmpeg
npm run build:facts
npm run dev               # http://localhost:3000
```

| Page | What it does |
|---|---|
| `/` | All parks on a map, by size or by age, with filters |
| `/parks/[id]` | Notices, fees, campgrounds, things to do, wildlife and photos |
| `/camp` | Every campground as a campfire on a night map, down to single sites: how last year's nights went, and the best chances for each month |
| `/life` | One tree with every kind of living thing in all the parks. Point at a park to light up its share |
| `/life/[id]` | The park's tree of life, and "I saw it!" |
| `/album` | The family's own photos on a map, visit by visit. Without a sign-in it shows an example |
| `/badges` | Badges, and keeping or loading a copy of the journal |

To use it on tablets at home, run `npm run start:home` and open `http://<this computer's name>.local:3000`. Anyone on the same network can open it. Browsers switch some features off on plain `http` addresses, so test there after using a new one.

To put it on AWS, see `infrastructure/terraform/README.md`.

## Staying up to date

| | At home | On AWS |
|---|---|---|
| Notices, such as closures | Asked for at most once an hour, when someone opens a park (`app/live/notices.json`) | A Lambda function writes the same file every hour |
| Fees, campgrounds, things to do, photos, outlines | `scripts/home.ts` downloads them once a day, builds the site again and changes over | CodeBuild runs `scripts/publish.ts` every night |
| Species lists | The daily download also fetches these once a week | The nightly build does the same |
| Each park's colour | Worked out from its main photo after every download. A new photo that cannot be read leaves its park in the site's usual blue | The nightly build does the same |
| Animal sounds | By hand: `npm run sync:sounds`, then look at the drawings in `public/sounds`. Both are in the repository | With the next publish |
| Campsites | The daily download also fetches these once a week | The nightly build does the same |
| Last year's bookings of them | Once a week it looks for a new file, which Recreation.gov publishes about once a year, and only then downloads it | The nightly build does the same |
| Species photos | By hand: `npm run sync:pictures`, then look at the new ones | Same, then `npm run deploy` |

- A download that is incomplete, or has lost half of something, is refused. The last good version stays, and the page shows its date.
- `npm run start:home` also picks up a newer `npm run build` within a minute, so there is no need to stop it. It keeps two folders, `.home-a` and `.home-b`, and a build never touches the one in use.
- `npm run refresh` downloads everything by hand.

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
- Two addresses are two different places to a browser, so finds made at one have to be moved to the other with "Keep a copy" and "Load a copy". Explorers with the same nickname are joined together.

## The family's album

On the Mac whose Photos library has the family's pictures, run:

```bash
npm run photos              # copies new park photos; add "-- --count" to only count them
npm run photos:check        # tests the copying on made-up pictures
```

macOS asks for permission the first time, and again after a change to `tools/photo-helper`. A park with photos counts as visited at once, and joins the breadcrumb trail on both maps. The site also suggests each visit, and no photo joins the album until someone confirms it and says who was there.

- **The copies hold no place, date or camera details.** They are drawn again, and every part of the file that could hold such details is dropped. The helper has no network code, but Photos itself may fetch an original from iCloud.
- A photo counts when it was taken inside a park, or within 5 km of one around a day the family was inside it. Videos and screenshots are skipped.
- Copies are in `data/family/album/`, which git ignores. Only the helper writes `photos.json`, and only the site writes `left-out.json`. A photo that was left out is deleted there and never copied again. The library is never changed.
- A photo that is later deleted from the library stays in the album. Take it out on the site.
- Before anyone signs in, the page shows an example with made-up visits and public park photos (`lib/example.ts`).
- `GET /api/picture` gives a picture only to the signed-in family. On AWS, CloudFront gives them, with a pass from the server: see `infrastructure/terraform/README.md`. `npm run photos:send` puts the copies there.

## Good to know

- `lib/facts.ts` is the only file that reads the database.
- On AWS, browsers refuse anything from a site that is not listed in `content_security_policy` in `infrastructure/terraform/modules/website/main.tf`. Add new sources of pictures or maps there.
- When NPS does not say something, the page says so. Do not turn a gap into a "no" or a "free".
- Park outlines leave out tiny pieces far from the park. Thin and scattered parks show their photo whole (`parkShape` in `lib/layouts.ts`).
- The park maps are from Mapbox and need a public `pk.` token in the root `.env` when the site is built: `MAPBOX_TOKEN` at home, and `MAPBOX_TOKEN_LIVE`, limited to the live site's address, for AWS. Without it the pages work and show no map.
- **Movement uses the browser and React, with no animation library.** A park's photo travels between pages with React's `<ViewTransition>`: both ends share the name `park-photo-<id>`, and only one element on a page may have it. The browser's own Back button does not animate, except in the album, which follows the address itself.
- **Page-change animations come in pairs** (`fade-in` and `fade-in-2`), because Safari skips one that the change before also had. Use `var(--fade-in)` in `::view-transition` rules, and give a new animation a twin.
- `lib/grow.ts` moves a photo within a page. Everything stands still for people who ask their device for less motion.
- **Any photo can open full screen**: wrap it in `PhotoButton` (`components/PhotoViewer.tsx`). Give each photo its credit, except the family's own.
- On screens up to 64rem wide the chosen park is a sheet over the map (`components/ChosenPark.tsx`). That width is in the file and in `app/home.css`; change both together.

## How it looks

- **Photos fill the screen edge to edge**: no rounded corners, no cards, no gaps between photos.
- **Each page takes its colours from its park's photo.** `<Tone>` sets `--hue` and `--tone`, and `app/globals.css` works out every other colour from those two. Yellow and pink are kept for the journal: been, seen and wishlist.
- `components/Wall.tsx` lays photos out so that every row is full, for any number of them (`lib/wall.ts`). `components/ParkHero.tsx` closes the first photo in to the park's real shape as the page scrolls (`lib/closing-in.ts`).
- Move and grow things that have their own place with `translate` and `scale`, not `transform`, or growing one also pushes it aside.
- Words on photos need the shading behind them that is there now. White Sands and Mammoth Cave have the brightest photos, so check those two after a change.
- Timings are in `app/motion.css`. Several movements there are adapted from [transitions.dev](https://github.com/Jakubantalik/transitions.dev) by Jakub Antalik, whose licence allows use in a finished site but not passing the collection on.

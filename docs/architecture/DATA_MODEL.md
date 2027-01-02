# Data model

One model serves the site, the badges and the AI features. The code is in `packages/core`.

## Two stores

| | Park facts | Family records |
|---|---|---|
| Holds | Parks, trails, campgrounds, alerts, species | Members, visits, hikes, stays, sightings, photos, trips, drafts |
| Store | SQLite file, rebuilt from source and read-only at runtime | DynamoDB, one partition per family |
| Defined in | `src/facts/schema.sql` | `src/family/records.ts` |
| Privacy | Public | Private. Never in the repository, which is public. |

Family records point to park facts by ID: `park_id`, `trail_id`, `campground_id`, `species_id`.

## Rules

1. **Unknown is a value.** A missing timed-entry line is `unknown`, not `no`. A missing fee is null, not free. Tools add a note when unknown data kept a park out of a result.
2. **Every fact has a source and a date.** Tools return both.
3. **Code does the arithmetic.** Tools return totals, so Claude never adds up rows.
4. **Claude proposes, an adult accepts.** `propose_trip` saves an `ai_draft` and checks every ID in it. `acceptDraft` turns it into a trip.
5. **The park helper looks things up, and the page shows them.** Claude searches with the tools in `publicToolDefinitions`, and answers with IDs and a few sentences. The server keeps only IDs that a search returned, and the page fills in photos, sounds, links and figures from the facts. It drops sentences with links, or with prices, times and counts that no tool gave, and for camping also those about what is or was free. Why and how, such as why geysers erupt, Claude may answer from what it knows. It gets the question, up to three earlier ones with their answers, the date, and the park and month on the page, and nothing from the family's journal.
5. **Tools return the least they can.** They return nicknames and distances, never login IDs or the home position.

## Species

- The lists come from [NPSpecies](https://irma.nps.gov/NPSpecies/), the Park Service's own database. `npm run sync:species` needs no key and does nothing when the lists are under a week old.
- **The import stops on a value it does not know**, so a change at NPS is noticed and not guessed at. The last good lists stay in use. `CONSERVATION_BY_CODE` in `src/facts/species.ts` follows the [Fish and Wildlife Service's codes](https://ecos.fws.gov/ecp0/html/db-status.html).
- Great Smoky Mountains lists about 22,000 living things, six times more than any other park, because scientists there are trying to record them all.
- An ID is a slug of the scientific name, such as `bison-bison`.
- Parks file one animal under different scientific names: grizzlies appear under several. `search_species` combines rows by common name for this reason.
- Only `present` records count as living in a park. The rest are probable, unconfirmed, historical, absent or false reports.
- **Counts measure what has been recorded, not only what lives there.** Some parks have surveyed insects or fungi closely and others hardly at all.

## Species photos

- Photos come from Wikimedia Commons, found through Wikidata. All may be reused if the author and licence are shown with a link, so never show one without its credit.
- **Some old names now mean a different animal.** The lists file elk under *Cervus elaphus*, now the European red deer. `NOW_CALLED` in `src/facts/pictures.ts` maps these. Add to it when a photo shows the wrong animal.
- Nobody has checked every photo. File names that mention bones, museums, maps or drawings are skipped.

## Sightings, stamps and badges

- `src/family/journal.ts` holds the rules. It also runs in the browser, so it imports only types.
- `src/family/sync.ts` holds the rules for sharing one journal between devices. Browsers get members, visits, photos, sightings, stamps and wishes (`SharedRecord`), and never the home position, a login ID or a draft.
- `src/family/album.ts` turns new photos into visits to look through. A `photo` record says which visit a photo is on and when it was taken, by the clock of that place. It never says where: the park is enough. The pictures themselves are not in the journal.
- **Where the family has been** is worked out from the visits and the days of the photos, by `stopsOf` in `family/album.ts`, and never stored. Photos count for everyone until a visit says who was there. Leaving the photos out takes the park off again.
- `photo_copy` lists the copies that are on AWS, and `left_out_photo` the ones nobody wants there. Neither goes to browsers with the journal.
- **The name of what is in a photo comes from BioCLIP**, and is a suggestion until someone taps "I saw it!". Then it is a `sighting` like any other, on the photo's day. The photo, its place and the model's guesses are not stored.
- **What Claude may later say about a photo is a proposal, like a trip is.** Save it as an `ai_draft` of a new kind that names the photo's ID, and turn it into a `caption` or a `sighting` only when an adult accepts it. The ID stays the same wherever the copies are kept, so nothing has to be moved for this.
- **Badges are worked out from sightings, not stored by the page.** Undoing a mistaken sighting undoes its badge. `badge_award` records are for the site, to keep the date an award was first shown.
- One living thing counts once, whatever scientific name each park uses.
- Every sighting and every stamp belongs to a visit. Those in one park on neighbouring days join one visit. `started_by` says whether a person recorded the visit or a find did, and a stamp counts as a find here; only such a visit is removed with the last of them. `photo` means that the place in a photo showed it. Such a visit stays, and gives the park's own stamp, as photos in the album do.
- **A `stamp` names a `stamp_place` and keeps its name.** NPS can close or rename a place, and the stamp stays. Each person has one stamp for each place.
- **A park with photos gives a stamp of its own**, worked out by `photoStamps` in `family/album.ts` and never stored. It has the park's name and the first day with photos, because photos do not say at which stamping place the family was.

## National Park Service data

- **Stamp places have no position**, so Sequoia's and Kings Canyon's are told apart by name, in `isKingsCanyonStamp`. NPS lists some places twice, as a visitor centre and as a place; they are kept once.
- **One recording can serve several species IDs**, because parks file one animal under different scientific names. `species_sound` holds the name of its files in `apps/web/public/sounds`. NPS asks that they are not played in a park, so the site says so wherever one can be played.
- **Campground months are a typical year, worked out from dated closures.** NPS publishes the coming winter's closure, not a yearly rule. `part` means open for some of the month. Floods, repairs and unclear entries become `unknown`. Show `season_note`, NPS's own words, beside the months, and check with the park before booking.
- **Timed entry says where it applies.** `some_places` is a road, a cave or a tram, not the park gate.
- **Nobody can say here whether a campsite is free.** Recreation.gov's API does not offer it, and its `robots.txt` asks programs to stay away from the address its own pages use. `campsite_month` and `campground_booking` hold how last year's nights went. Call them chances, and link to Recreation.gov for the dates.
- **A cancelled booking has no mark in Recreation.gov's list.** A night that was booked twice must have been given up once, so that is what `nights_again` counts. One that was given up and never booked again counts as taken.
- **A campsite nobody booked for over 30 days counts as closed**, not as free. Places that many people share, as at Camp 4, have no booking figures.
- **Accessible campsites are named only when somebody asks for one**, on the page and in `find_campsites`.
- **Sequoia and Kings Canyon share one NPS code.** Campgrounds are split by latitude, checked against the official boundaries. Descriptions, fees, photos and alerts are the same for both.
- **`free_to_use = 0` marks a photo by an outside photographer, or one with no credit.** Ask permission before publishing it. Where that leaves a park with none, public domain photos from `data/source/park-photos.csv` fill in. Always show the credit.
- **Outlines are in `park_boundary`**, simplified to suit each park's size. They are for drawing, not for deciding whether a place is inside a park.
- **Alerts age quickly.** The site checks them hourly, apart from the other facts: see `apps/web/README.md`.

## Commands

```bash
npm install
npm run sync:nps      # downloads NPS data to data/build/nps.json; needs NPS_API_KEY in .env
npm run sync:species  # park species lists; a minute or two, no key
npm run sync:pictures # finds species photos; about 15 minutes the first time, and it can be stopped and resumed
npm run sync:boundaries # park outlines from the NPS Land Resources Division; a few seconds
npm run sync:campsites # campsites and last year's bookings; needs RECREATIONS_GOVERNMENT_API_KEY in .env, and unzip
npm run build:facts   # builds the park facts, with whichever downloads are there
npm test
npm run typecheck
```

`test/questions.test.ts` holds questions a family would ask. Add one there before adding a field or a tool.

Not imported yet: trails and best months. Their tables exist and are tested with invented rows.

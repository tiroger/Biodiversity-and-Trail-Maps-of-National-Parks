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
5. **Tools return the least they can.** They return nicknames and distances, never login IDs or the home position.

## Species

- An ID is a slug of the scientific name, such as `bison-bison`.
- Parks file one animal under different scientific names: grizzlies appear under several. `search_species` combines rows by common name for this reason.
- Only `present` records count as living in a park. The rest are unconfirmed, historical, absent or false reports.
- **Counts measure what has been recorded, not only what lives there.** Some parks have surveyed insects or fungi closely and others hardly at all.

## National Park Service data

- **Campground months are a typical year, worked out from dated closures.** NPS publishes the coming winter's closure, not a yearly rule. `part` means open for some of the month. Floods, repairs and unclear entries become `unknown`. Show `season_note`, NPS's own words, beside the months, and check with the park before booking.
- **Timed entry says where it applies.** `some_places` is a road, a cave or a tram, not the park gate.
- **Sequoia and Kings Canyon share one NPS code.** Campgrounds are split by latitude, checked against the official boundaries. Descriptions, fees, photos and alerts are the same for both.
- **`nps_photo = 0` marks a photo by an outside photographer, or one with no credit.** Check permission before publishing it. Always show the credit.
- **Alerts age quickly.** Run the sync at least daily once the site is live.

## Commands

```bash
npm install
npm run sync:nps      # downloads NPS data to data/build/nps.json; needs NPS_API_KEY in .env
npm run build:facts   # builds the park facts, with the NPS download if there is one
npm test
npm run typecheck
```

`test/questions.test.ts` holds questions a family would ask. Add one there before adding a field or a tool.

Not imported yet: trails and best months. Their tables exist and are tested with invented rows.

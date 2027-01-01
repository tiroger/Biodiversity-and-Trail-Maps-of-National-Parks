# Source data

`npm run build:facts` turns these files and the downloads in `data/build/` into `data/build/park-facts.sqlite`.

| File | What it is | Where it came from |
|---|---|---|
| `parks.csv` | The 64 national parks | Codes and park list checked against the NPS Land Resources boundary service. Coordinates, acres and dates from [Wikipedia's list](https://en.wikipedia.org/wiki/List_of_national_parks_of_the_United_States) (CC BY-SA). Read on 2026-12-30. |
| `park-photos.csv` | Photos for parks where NPS offers only outside photographers' work | Public domain photos from Wikimedia Commons, chosen by hand on 2026-12-30. `page_url` shows each one's licence. |
| `sounds.csv` | Recordings of animals by the National Park Service | Chosen by hand from NPS's own recordings on 2027-01-01. All are in the public domain. `page_url` shows each one's page, and `from` is the second it should start at, if the best part was not found by itself. |
| `sounds.json` | Made by `npm run sync:sounds`: where each cut starts, and how loud it is | The same recordings |
| `campsites.json` | Every site that NPS lets people book, and how each month of last year's bookings went. Only a starting point: `npm run sync:campsites` keeps a newer one in `data/build`. Copy that here after changing what the file holds | Data source: [Recreation.gov](https://ridb.recreation.gov/), its API and its yearly list of reservations. Only totals are kept, and nothing about the people who booked. |

NPS asks that these sounds are not played in a park, because that disturbs the animals.

Sequoia (`sequ`) and Kings Canyon (`kica`) are two parks that share the NPS API code `seki`.

Species lists are downloaded from [NPSpecies](https://irma.nps.gov/NPSpecies/) by `npm run sync:species`. NPS publishes an empty list for `jeff`.

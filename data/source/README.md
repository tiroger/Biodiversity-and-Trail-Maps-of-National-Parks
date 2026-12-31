# Source data

`npm run build:facts` turns these files and the downloads in `data/build/` into `data/build/park-facts.sqlite`.

| File | What it is | Where it came from |
|---|---|---|
| `parks.csv` | The 64 national parks | Codes and park list checked against the NPS Land Resources boundary service. Coordinates, acres and dates from [Wikipedia's list](https://en.wikipedia.org/wiki/List_of_national_parks_of_the_United_States) (CC BY-SA). Read on 2026-12-30. |
| `park-photos.csv` | Photos for parks where NPS offers only outside photographers' work | Public domain photos from Wikimedia Commons, chosen by hand on 2026-12-30. `page_url` shows each one's licence. |

Sequoia (`sequ`) and Kings Canyon (`kica`) are two parks that share the NPS API code `seki`.

Species lists are downloaded from [NPSpecies](https://irma.nps.gov/NPSpecies/) by `npm run sync:species`. NPS publishes an empty list for `jeff`. `resources/species.csv`, compiled by the original project team in 2019, is no longer used here.

# Source data

`npm run build:facts` turns these files into `data/build/park-facts.sqlite`.

| File | What it is | Where it came from |
|---|---|---|
| `parks.csv` | The 64 national parks | Codes and park list checked against the NPS Land Resources boundary service. Coordinates, acres and dates from [Wikipedia's list](https://en.wikipedia.org/wiki/List_of_national_parks_of_the_United_States) (CC BY-SA). Read on 2026-12-30. |
| `../../resources/species.csv` | 119,248 park species records | Compiled by the original project team in August 2019 |
| `../../resources/parks.csv` | 2019 park names and codes | Same. Used only to match the species list to parks. |

Sequoia (`sequ`) and Kings Canyon (`kica`) are two parks that share the NPS API code `seki`.

The species list has no data for `chir`, `indu`, `jeff`, `neri`, `npsa`, `viis` or `whsa`.

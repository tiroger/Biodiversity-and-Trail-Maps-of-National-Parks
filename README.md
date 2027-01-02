# Park Journal

Explore the 64 US national parks, see what lives in each one, and keep a family journal of visits, sightings, badges and photos.

**https://nationalparks.cyclingscientist.com**

- **Parks**: a map of them all, and a page for each with notices, fees, campgrounds, things to do and a 3D trail map.
- **Camp**: a night map of every campground, with how early each site went last year and how often sites opened up again.
- **Ask**: on every page, a signed-in family can ask anything about the parks, from wolves and geysers to a shady tent site. Claude looks it up in the park facts, and the page shows the photos, sounds and places.
- **What did we see?**: show Ask a photo, and [BioCLIP](https://huggingface.co/imageomics/bioclip-2.5-vith14) names the animal or plant. The place in the photo tells which park it was, and that the family was there. The place never leaves the phone. [How well it does](models/species/README.md)
- **Tree of life**: every kind of living thing on the parks' species lists, drawn with D3.
- **Album**: the family's own photos on a map. Only the signed-in family sees them. Everyone else sees an example.
- **Badges**: for visits, and for plants and animals seen.

## Run it

It needs Node 22.18 or newer, and a free [National Park Service API key](https://www.nps.gov/subjects/developer/get-started.htm) in a file called `.env`:

```bash
NPS_API_KEY=...
MAPBOX_TOKEN=...   # optional, for the trail maps
RECREATIONS_GOVERNMENT_API_KEY=...   # optional, for newer campsites
```

```bash
npm install
npm run refresh         # downloads the park facts
npm run sync:pictures   # species photos, slow the first time
npm run build:facts     # puts those photos in
npm run dev             # http://localhost:3000
```

## Where things are

| Folder | What is in it |
|---|---|
| [apps/web](apps/web/README.md) | The website |
| `packages/core` | Park facts, journal and badge rules. See the [data model](docs/architecture/DATA_MODEL.md) |
| [data/source](data/source/README.md) | The list of parks, and photos chosen by hand |
| [infrastructure/terraform](infrastructure/terraform/README.md) | Everything on AWS |
| `tools/photo-helper` | Copies park photos from a Mac's photo library |

Park facts are from the National Park Service and Wikipedia, photos from the National Park Service and Wikimedia Commons, and campsites from Recreation.gov. The site credits each one.

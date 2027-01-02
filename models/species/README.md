# What did we see?

Compares models that name the animal or plant in a photo taken in a park.

The 929 test photos were shared on [iNaturalist](https://www.inaturalist.org) under an open licence. They were taken in 59 parks since March 2026, after every model here was released, so no model has learned from them. Only the numbers of the observations are kept here.

Right answers on the 468 photos that were not used to set anything, in percent. The species on the park's list get a head start, and the other parks' can still win.

| Model | First guess | In the first three | How often it is sure | Right when sure |
|---|---|---|---|---|
| [CLIP](https://huggingface.co/laion/CLIP-ViT-L-14-laion2B-s32B-b82K), for any picture | 16.7 | 26.5 | 2.6 | 83.3 |
| [BioCLIP 2](https://huggingface.co/imageomics/bioclip-2) | 66.0 | 78.2 | 50.4 | 89.0 |
| [BioCLIP 2.5](https://huggingface.co/imageomics/bioclip-2.5-vith14) | 73.5 | 84.2 | 45.9 | 93.5 |

About one photo in eight shows a species that the site does not know by the name iNaturalist uses. Those count as wrong. All figures are in `results.json`.

```sh
npm run build:facts                 # in the main folder, once
uv run python make_test_set.py      # picks new photos, unless .work still has the last ones
uv run python encode.py bioclip-2.5 # also bioclip-2 and clip
uv run python compare.py
```

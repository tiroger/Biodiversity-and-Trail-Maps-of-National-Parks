"""
How often each model names the right species, and how sure it can be.

Three ways to use the place where a photo was taken: not at all, only the
species on that park's list, or those first and the other parks' after them.
Everything that is set is set on one half of the photos and measured on the
other. A photo counts as wrong when the site does not know its species.
"""
import json
from itertools import product

import numpy as np

from facts import HERE, WORK, park_lists, rows, test_set

WORDINGS = ("common", "latin", "both", "lineage")
OFTEN = {"abundant": 4, "common": 3, "uncommon": 2, "occasional": 1, "rare": 0, "unknown": 1.5}
WEIGHTS = (0, 0.25, 0.5, 0.75, 1)
HEAD_STARTS = (1, 2, 3, 4, 6)
RIGHT_WHEN_SURE = 0.9


def share(hits) -> float:
    return round(100 * float(np.mean(hits)), 1) if len(hits) else 0.0


class Model:
    def __init__(self, name: str, photos: list[dict], lists: dict[str, dict[str, str]]):
        kept = np.load(WORK / f"{name}.npz")
        self.ids = kept["species"]
        spot = {species: i for i, species in enumerate(self.ids)}
        where = {int(photo): i for i, photo in enumerate(kept["photos"])}
        images = kept["images"].astype(np.float32)[[where[entry["photo"]] for entry in photos]]
        self.like = {wording: float(kept["scale"]) * images @ kept[wording].astype(np.float32).T for wording in WORDINGS}
        self.truth = np.array([spot.get(entry["species"], -1) for entry in photos])
        self.parks = np.array([entry["park"] for entry in photos])
        self.lists = {park: (np.array([spot[species] for species in kinds]), np.array([OFTEN[often] for often in kinds.values()], dtype=np.float32)) for park, kinds in lists.items()}

    def scores(self, wording: str, use: str, weight: float = 0, head_start: float = 0) -> np.ndarray:
        scores = self.like[wording].copy()
        if use == "nothing":
            return scores
        for park in np.unique(self.parks):
            mine = np.flatnonzero(self.parks == park)
            spots, often = self.lists[park]
            lift = np.full(scores.shape[1], -np.inf if use == "list only" else 0, dtype=np.float32)
            lift[spots] = weight * often + head_start
            scores[mine] += lift
        return scores


def best(scores: np.ndarray, count: int) -> np.ndarray:
    top = np.argpartition(-scores, count, axis=1)[:, :count]
    return np.take_along_axis(top, np.argsort(-np.take_along_axis(scores, top, 1), axis=1), 1)


def sureness(scores: np.ndarray) -> np.ndarray:
    top = scores.max(axis=1, keepdims=True)
    return 1 / np.exp(scores - top).sum(axis=1)


def main() -> None:
    lists, photos = park_lists(), test_set()
    group = {row["species_id"]: row["category"] for row in rows("SELECT species_id, category FROM species")}
    tune, test = (np.array([entry["half"] == half for entry in photos]) for half in ("tune", "test"))
    report = {
        "photos": len(photos), "parks": len({entry["park"] for entry in photos}), "measured_on": int(test.sum()),
        "species_on_the_parks_list": share([entry["listed"] for entry in photos]), "species_known_to_the_site": share([entry["species"] is not None for entry in photos]), "models": {},
    }
    for name in sorted(file.stem for file in WORK.glob("*.npz")):
        model = Model(name, photos, lists)
        right = lambda scores, which: share(scores[which].argmax(axis=1) == model.truth[which])
        ways = {}
        for use in ("nothing", "list only", "list first"):
            choices = [(wording, weight, start) for wording, weight, start in product(WORDINGS, WEIGHTS if use != "nothing" else (0,), HEAD_STARTS if use == "list first" else (0,))]
            wording, weight, start = max(choices, key=lambda choice: right(model.scores(choice[0], use, *choice[1:]), tune))
            scores = model.scores(wording, use, weight, start)
            top, sure = best(scores, 5), sureness(scores)
            hit = top[:, 0] == model.truth
            # The lowest sureness from which nine in ten answers were right.
            order = np.flatnonzero(tune)[np.argsort(-sure[tune])]
            good = np.flatnonzero(np.cumsum(hit[order]) / np.arange(1, len(order) + 1) >= RIGHT_WHEN_SURE)
            bar = float(sure[order[good[-1]]]) if len(good) else 1.0
            firm = test & (sure >= bar)
            genus = lambda i: model.ids[i].split("-")[0]
            ways[use] = {
                "wording": wording, "weight": weight, "head_start": start,
                "first_guess": share(hit[test]), "in_first_three": share((top[:, :3] == model.truth[:, None]).any(axis=1)[test]), "in_first_five": share((top == model.truth[:, None]).any(axis=1)[test]),
                "right_genus": share([model.truth[i] >= 0 and genus(top[i, 0]) == genus(model.truth[i]) for i in np.flatnonzero(test)]),
                "sure_from": round(bar, 3), "how_often_sure": share(firm[test]), "right_when_sure": share(hit[firm]),
                "by_group": {kind: [share(hit[mine]), share((top[:, :3] == model.truth[:, None]).any(axis=1)[mine]), len(mine)] for kind in sorted(set(group.values())) for mine in [np.array([i for i in np.flatnonzero(test) if photos[i]["species"] and group[photos[i]["species"]] == kind], dtype=int)] if len(mine)},
            }
        report["models"][name] = ways
    (HERE / "results.json").write_text(json.dumps(report, indent=2) + "\n")
    print(f"{report['photos']} photos from {report['parks']} parks, measured on {report['measured_on']}. On the park's list: {report['species_on_the_parks_list']}%. Known to the site: {report['species_known_to_the_site']}%.")
    for name, ways in report["models"].items():
        for use, way in ways.items():
            print(f"{name:12} {use:11} first {way['first_guess']:5} three {way['in_first_three']:5} genus {way['right_genus']:5} | sure {way['how_often_sure']:5}% of the time, then right {way['right_when_sure']:5} | {way['wording']} {way['weight']} {way['head_start']}")


if __name__ == "__main__":
    main()

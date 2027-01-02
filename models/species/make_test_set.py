"""
Picks photos that people took in the parks and shared on iNaturalist under an
open licence. All are newer than the models, so no model has learned from them.
Only the number of each observation is kept in the project, not the photo.
"""
import hashlib
import json
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

from facts import PHOTOS, TEST_SET, WORK, park_lists, rows

SINCE = "2026-03-01"
PER_PARK = 16
AGENT = {"User-Agent": "national-parks-site"}


def inside(lng: float, lat: float, polygons) -> bool:
    """Whether a point lies in the park: an odd number of edges to its right."""
    odd = False
    for polygon in polygons:
        for ring in polygon:
            for (x1, y1), (x2, y2) in zip(ring, ring[1:]):
                if (y1 > lat) != (y2 > lat) and lng < (x2 - x1) * (lat - y1) / (y2 - y1) + x1:
                    odd = not odd
    return odd


def fetch(url: str) -> bytes:
    for wait in (2, 10, 30, None):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=AGENT), timeout=40) as reply:
                return reply.read()
        except OSError:
            if wait is None:
                raise
            time.sleep(wait)
    raise AssertionError


def seen_in(park: str, outline: str) -> list[dict]:
    kept = WORK / f"seen-{park}.json"
    if kept.exists():
        return json.loads(kept.read_text())
    polygons = json.loads(outline)["coordinates"]
    points = [point for polygon in polygons for ring in polygon for point in ring]
    # Some of the Aleutians lie beyond the date line. Their far side is left out.
    lngs = [x for x, _ in points if x < 0] or [x for x, _ in points]
    lats = [y for _, y in points]
    query = urllib.parse.urlencode({
        "swlng": min(lngs), "nelng": max(lngs), "swlat": min(lats), "nelat": max(lats), "d1": SINCE, "quality_grade": "research",
        "photo_license": "cc0,cc-by", "captive": "false", "geoprivacy": "open", "taxon_geoprivacy": "open", "order_by": "random", "per_page": 200,
    })
    found, kinds = [], set()
    for entry in json.loads(fetch(f"https://api.inaturalist.org/v1/observations?{query}"))["results"]:
        name = " ".join(entry["taxon"]["name"].split()[:2])
        photo = next((photo for photo in entry["photos"] if photo["license_code"] in ("cc0", "cc-by")), None)
        lng, lat = (entry.get("geojson") or {}).get("coordinates", (None, None))
        if not photo or lng is None or entry["taxon"]["rank_level"] > 10 or name in kinds or not inside(float(lng), float(lat), polygons):
            continue
        kinds.add(name)
        found.append({"observation": entry["id"], "photo": photo["id"], "kind": photo["url"].split(".")[-1].split("?")[0], "park": park, "name": name, "group": entry["taxon"].get("iconic_taxon_name")})
    kept.write_text(json.dumps(found[:PER_PARK]))
    return found[:PER_PARK]


def main() -> None:
    lists = park_lists()
    ids = {row["scientific_name"].lower(): row["species_id"] for row in rows("SELECT species_id, scientific_name FROM species")}
    chosen = []
    parks = [row for row in rows("SELECT park_id, outline FROM park_boundary ORDER BY park_id") if row["park_id"] in lists]
    WORK.mkdir(exist_ok=True)

    def look(turn: int) -> list[dict]:
        time.sleep(turn % 4)  # iNaturalist asks for no more than one request a second.
        return seen_in(parks[turn]["park_id"], parks[turn]["outline"])

    with ThreadPoolExecutor(4) as pool:
        found = list(pool.map(look, range(len(parks))))
    for entry in (entry for park in found for entry in park):
        species = ids.get(entry.pop("name").lower())
        # What is set by one half of the photos is measured on the other.
        half = "tune" if hashlib.sha256(str(entry["observation"]).encode()).digest()[0] < 128 else "test"
        chosen.append({**entry, "species": species, "listed": species in lists[entry["park"]], "half": half})
    PHOTOS.mkdir(exist_ok=True)

    def keep(entry: dict) -> None:
        file = PHOTOS / f"{entry['photo']}.jpg"
        if not file.exists():
            file.write_bytes(fetch(f"https://inaturalist-open-data.s3.amazonaws.com/photos/{entry['photo']}/medium.{entry['kind']}"))

    with ThreadPoolExecutor(8) as pool:
        list(pool.map(keep, chosen))
    TEST_SET.write_text("[\n" + ",\n".join(json.dumps(entry) for entry in chosen) + "\n]\n")
    listed = sum(entry["listed"] for entry in chosen)
    print(f"{len(chosen)} photos from {len({entry['park'] for entry in chosen})} parks. {listed} show a species on the park's list.")


if __name__ == "__main__":
    main()

"""The park facts the site already has: which species each park lists."""
import json
import sqlite3
from pathlib import Path

HERE = Path(__file__).parent
WORK = HERE / ".work"
PHOTOS = HERE / ".photos"
TEST_SET = HERE / "test-set.json"
FACTS = HERE.parents[1] / "data/build/park-facts.sqlite"
# The same ones the tree of life shows.
LISTED = "presence IN ('present', 'probable')"


def rows(query: str, *values):
    with sqlite3.connect(f"file:{FACTS}?mode=ro", uri=True) as facts:
        facts.row_factory = sqlite3.Row
        return facts.execute(query, values).fetchall()


def park_lists() -> dict[str, dict[str, str]]:
    """For each park, its species and how often they are seen there."""
    lists: dict[str, dict[str, str]] = {}
    for row in rows(f"SELECT park_id, species_id, abundance FROM park_species WHERE {LISTED}"):
        lists.setdefault(row["park_id"], {})[row["species_id"]] = row["abundance"]
    return lists


def test_set() -> list[dict]:
    return json.loads(TEST_SET.read_text())

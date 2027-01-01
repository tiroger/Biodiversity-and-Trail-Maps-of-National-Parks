-- Park facts: public, read-only at runtime, rebuilt from source by build.ts.
-- Family data never goes in this file; it lives in DynamoDB (src/family).
--
-- Every fact row names its source and when it was fetched, so an answer can
-- say where a fact came from and how old it is.
PRAGMA foreign_keys = ON;

CREATE TABLE source (
  source_id  TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  url        TEXT NOT NULL,
  fetched_on TEXT NOT NULL,
  note       TEXT
) STRICT;

CREATE TABLE park (
  park_id              TEXT PRIMARY KEY,            -- lower-case NPS unit code; the ID used everywhere
  nps_api_code         TEXT NOT NULL,               -- differs for Sequoia and Kings Canyon, which share "seki"
  name                 TEXT NOT NULL UNIQUE,
  latitude             REAL NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude            REAL NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  acres                INTEGER NOT NULL CHECK (acres > 0),
  established_on       TEXT NOT NULL,
  source_id            TEXT NOT NULL REFERENCES source
) STRICT;

CREATE TABLE park_state (
  park_id TEXT NOT NULL REFERENCES park,
  state   TEXT NOT NULL CHECK (length(state) = 2),
  PRIMARY KEY (park_id, state)
) STRICT, WITHOUT ROWID;

-- What NPS says about a park. Absent until the NPS import has run.
CREATE TABLE park_profile (
  park_id              TEXT PRIMARY KEY REFERENCES park,
  summary              TEXT NOT NULL,               -- one or two sentences; what Claude reads first
  description          TEXT NOT NULL,
  weather              TEXT,
  url                  TEXT NOT NULL,
  vehicle_fee_usd      REAL,                        -- NULL means NPS lists no private-vehicle fee, not "free"
  timed_entry          TEXT NOT NULL CHECK (timed_entry IN ('whole_park','some_places','unknown')),
  timed_entry_note     TEXT,
  source_id            TEXT NOT NULL REFERENCES source
) STRICT;

CREATE TABLE park_fee (
  park_id     TEXT NOT NULL REFERENCES park,
  position    INTEGER NOT NULL,
  title       TEXT NOT NULL,
  amount_usd  REAL NOT NULL CHECK (amount_usd >= 0),
  description TEXT,
  source_id   TEXT NOT NULL REFERENCES source,
  PRIMARY KEY (park_id, position)
) STRICT, WITHOUT ROWID;

CREATE TABLE park_activity (
  park_id   TEXT NOT NULL REFERENCES park,
  activity  TEXT NOT NULL,
  source_id TEXT NOT NULL REFERENCES source,
  PRIMARY KEY (park_id, activity)
) STRICT, WITHOUT ROWID;

CREATE TABLE park_image (
  park_id   TEXT NOT NULL REFERENCES park,
  position  INTEGER NOT NULL,
  url       TEXT NOT NULL,
  title     TEXT,
  alt_text  TEXT NOT NULL,
  caption   TEXT,
  credit    TEXT NOT NULL,                          -- always shown with the image
  free_to_use INTEGER NOT NULL CHECK (free_to_use IN (0, 1)), -- 1: by NPS, or public domain. 0: an outside photographer; ask permission before publishing
  source_id TEXT NOT NULL REFERENCES source,
  PRIMARY KEY (park_id, position)
) STRICT, WITHOUT ROWID;

CREATE TABLE park_boundary (
  park_id   TEXT PRIMARY KEY REFERENCES park,
  outline   TEXT NOT NULL,                          -- GeoJSON MultiPolygon, simplified
  source_id TEXT NOT NULL REFERENCES source
) STRICT;

CREATE TABLE park_month (
  park_id   TEXT NOT NULL REFERENCES park,
  month     INTEGER NOT NULL CHECK (month BETWEEN 1 AND 12),
  rating    TEXT NOT NULL CHECK (rating IN ('best','good','poor','unknown')),
  reason    TEXT,
  source_id TEXT NOT NULL REFERENCES source,
  PRIMARY KEY (park_id, month)
) STRICT, WITHOUT ROWID;

CREATE TABLE campground (
  campground_id        TEXT PRIMARY KEY,
  park_id              TEXT NOT NULL REFERENCES park,
  name                 TEXT NOT NULL,
  description          TEXT,
  latitude             REAL,
  longitude            REAL,
  sites_total          INTEGER,
  sites_reservable     INTEGER,
  sites_first_come     INTEGER,
  reservation_url      TEXT,
  season_note          TEXT,                        -- NPS's own words, shown beside the months
  potable_water        TEXT NOT NULL CHECK (potable_water IN ('yes','no','unknown')),
  showers              TEXT NOT NULL CHECK (showers IN ('yes','no','unknown')),
  source_id            TEXT NOT NULL REFERENCES source
) STRICT;
CREATE INDEX campground_park ON campground (park_id);

CREATE TABLE campground_month (
  campground_id TEXT NOT NULL REFERENCES campground,
  month         INTEGER NOT NULL CHECK (month BETWEEN 1 AND 12),
  status        TEXT NOT NULL CHECK (status IN ('open','part','closed','unknown')),
  PRIMARY KEY (campground_id, month)
) STRICT, WITHOUT ROWID;

CREATE TABLE trail (
  trail_id          TEXT PRIMARY KEY,
  park_id           TEXT NOT NULL REFERENCES park,
  name              TEXT NOT NULL,
  distance_miles    REAL CHECK (distance_miles > 0),
  elevation_gain_ft INTEGER,
  difficulty        TEXT NOT NULL CHECK (difficulty IN ('easy','moderate','hard','unknown')),
  kid_friendly      TEXT NOT NULL CHECK (kid_friendly IN ('yes','no','unknown')),
  source_id         TEXT NOT NULL REFERENCES source
) STRICT;
CREATE INDEX trail_park ON trail (park_id);

CREATE TABLE thing_to_do (
  thing_id             TEXT PRIMARY KEY,
  title                TEXT NOT NULL,
  summary              TEXT NOT NULL,
  url                  TEXT NOT NULL,
  minutes_min          INTEGER,
  minutes_max          INTEGER,
  pets_allowed         TEXT NOT NULL CHECK (pets_allowed IN ('yes','no')),
  reservation_required TEXT NOT NULL CHECK (reservation_required IN ('yes','no')),
  source_id            TEXT NOT NULL REFERENCES source
) STRICT;

CREATE TABLE thing_park (
  thing_id TEXT NOT NULL REFERENCES thing_to_do,
  park_id  TEXT NOT NULL REFERENCES park,
  PRIMARY KEY (park_id, thing_id)
) STRICT, WITHOUT ROWID;

CREATE TABLE thing_tag (
  thing_id TEXT NOT NULL REFERENCES thing_to_do,
  kind     TEXT NOT NULL CHECK (kind IN ('activity','season')),
  value    TEXT NOT NULL,
  PRIMARY KEY (thing_id, kind, value)
) STRICT, WITHOUT ROWID;

-- Single campsites, for campgrounds that are booked at Recreation.gov.
CREATE TABLE campsite (
  site_id       TEXT PRIMARY KEY,                   -- Recreation.gov's own number
  campground_id TEXT NOT NULL REFERENCES campground,
  name          TEXT NOT NULL,
  loop          TEXT,
  kind          TEXT NOT NULL CHECK (kind IN ('any','tent','rv','walk_in','group','cabin','horse')),
  latitude      REAL,
  longitude     REAL,
  people_max    INTEGER,
  vehicle_ft    INTEGER,                            -- longest vehicle or trailer
  shade         TEXT NOT NULL CHECK (shade IN ('yes','no','unknown')),
  electric      TEXT NOT NULL CHECK (electric IN ('yes','no','unknown')),
  campfire      TEXT NOT NULL CHECK (campfire IN ('yes','no','unknown')),
  pets          TEXT NOT NULL CHECK (pets IN ('yes','no','unknown')),
  accessible    INTEGER NOT NULL CHECK (accessible IN (0, 1)),
  reservable    INTEGER NOT NULL CHECK (reservable IN (0, 1)),
  photo_url     TEXT,
  photo_credit  TEXT,
  source_id     TEXT NOT NULL REFERENCES source
) STRICT;
CREATE INDEX campsite_campground ON campsite (campground_id);

-- How last year's nights went. This is never whether a site is free now.
CREATE TABLE campsite_month (
  site_id      TEXT NOT NULL REFERENCES campsite,
  month        INTEGER NOT NULL CHECK (month BETWEEN 1 AND 12),
  nights_open  INTEGER NOT NULL CHECK (nights_open > 0),
  nights_taken INTEGER NOT NULL,
  days_ahead   INTEGER,                             -- when the usual night was first booked; null if the usual night stayed free
  nights_again INTEGER NOT NULL,                    -- booked again after somebody cancelled
  PRIMARY KEY (site_id, month),
  CHECK (nights_taken <= nights_open AND nights_again <= nights_taken)
) STRICT, WITHOUT ROWID;
CREATE TABLE campground_booking (
  campground_id TEXT NOT NULL REFERENCES campground,
  month         INTEGER NOT NULL CHECK (month BETWEEN 1 AND 12),
  nights_open   INTEGER NOT NULL CHECK (nights_open > 0),
  nights_taken  INTEGER NOT NULL,
  half_gone     INTEGER,                            -- days ahead by which half the nights were booked; null if they never were
  again_percent INTEGER NOT NULL,                   -- of the booked nights, those booked again after somebody cancelled
  late_percent  INTEGER NOT NULL,                   -- of the booked nights, those last booked in the final week
  gone          TEXT NOT NULL,                      -- JSON: percent booked by each of DAYS_AHEAD in campsites.ts
  source_id     TEXT NOT NULL REFERENCES source,
  PRIMARY KEY (campground_id, month)
) STRICT, WITHOUT ROWID;

-- Places with a stamp for a Passport To Your National Parks. A family's stamps name one by its ID.
CREATE TABLE stamp_place (
  place_id  TEXT NOT NULL,
  park_id   TEXT NOT NULL REFERENCES park,
  name      TEXT NOT NULL,
  source_id TEXT NOT NULL REFERENCES source,
  PRIMARY KEY (park_id, place_id)
) STRICT, WITHOUT ROWID;

CREATE TABLE alert (
  alert_id    TEXT NOT NULL,
  park_id     TEXT NOT NULL REFERENCES park,
  category    TEXT NOT NULL,
  title       TEXT NOT NULL,
  description TEXT NOT NULL,
  url         TEXT,
  indexed_on  TEXT,
  source_id   TEXT NOT NULL REFERENCES source,
  PRIMARY KEY (park_id, alert_id)
) STRICT, WITHOUT ROWID;

CREATE TABLE species (
  species_id      TEXT PRIMARY KEY,                 -- slug of the scientific name
  scientific_name TEXT NOT NULL,
  common_name     TEXT,                             -- the name most parks use
  category        TEXT NOT NULL,
  order_name      TEXT,
  family_name     TEXT
) STRICT;

CREATE TABLE species_name (
  species_id TEXT NOT NULL REFERENCES species,
  name       TEXT NOT NULL,
  PRIMARY KEY (species_id, name)
) STRICT, WITHOUT ROWID;

CREATE TABLE species_image (
  species_id  TEXT PRIMARY KEY REFERENCES species,
  url         TEXT NOT NULL,
  page_url    TEXT NOT NULL,                        -- link to it wherever the photo is shown
  artist      TEXT NOT NULL,                        -- always shown with the photo, beside its licence
  license     TEXT NOT NULL,
  license_url TEXT,
  source_id   TEXT NOT NULL REFERENCES source
) STRICT;

-- A recording of the animal, in the public domain and by NPS. Its files are in apps/web/public/sounds.
CREATE TABLE species_sound (
  species_id TEXT PRIMARY KEY REFERENCES species,
  sound      TEXT NOT NULL,                         -- the name of its files
  verb       TEXT,                                  -- what the animal does, where NPS says so
  seconds    REAL NOT NULL CHECK (seconds > 0),
  levels     TEXT NOT NULL,                         -- how loud it is, 0 to 9, 15 times a second
  title      TEXT NOT NULL,
  credit     TEXT NOT NULL,                         -- always shown with the sound
  page_url   TEXT NOT NULL,
  source_id  TEXT NOT NULL REFERENCES source
) STRICT;

CREATE TABLE park_species (
  park_id      TEXT NOT NULL REFERENCES park,
  species_id   TEXT NOT NULL REFERENCES species,
  presence     TEXT NOT NULL CHECK (presence IN ('present','probable','unconfirmed','historical','absent','false_report','unknown')),
  nativeness   TEXT NOT NULL CHECK (nativeness IN ('native','not_native','unknown')),
  abundance    TEXT NOT NULL CHECK (abundance IN ('abundant','common','uncommon','occasional','rare','unknown')),
  conservation TEXT NOT NULL,
  seasonality  TEXT,
  shared_list  INTEGER NOT NULL CHECK (shared_list IN (0, 1)), -- 1: the source lists two parks together
  source_id    TEXT NOT NULL REFERENCES source,
  PRIMARY KEY (park_id, species_id)
) STRICT, WITHOUT ROWID;
CREATE INDEX park_species_species ON park_species (species_id, presence);

CREATE VIRTUAL TABLE species_search USING fts5(species_id UNINDEXED, names, tokenize = 'porter unicode61');

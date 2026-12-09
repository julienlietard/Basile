-- Phase 3: equipment data on the catalogue, builds, character progression.
-- Additive only: existing rows keep working (slot NULL until the catalogue is re-imported).

ALTER TABLE catalog_items ADD COLUMN slot TEXT CHECK (
  slot IS NULL OR slot IN ('main_hand', 'off_hand', 'head', 'armor', 'shoes', 'cape', 'bag',
                           'mount', 'food', 'potion')
);
ALTER TABLE catalog_items ADD COLUMN two_handed INTEGER NOT NULL DEFAULT 0
  CHECK (two_handed IN (0, 1));
ALTER TABLE catalog_items ADD COLUMN item_power INTEGER
  CHECK (item_power IS NULL OR item_power > 0);
CREATE INDEX idx_catalog_items_slot ON catalog_items (slot, tier);

-- Builds belong to the installation (shared by every character), like a personal library.
CREATE TABLE builds (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL CHECK (length(trim(name)) > 0),
  content     TEXT NOT NULL CHECK (content IN ('pve', 'pvp', 'gathering', 'other')),
  group_size  TEXT CHECK (group_size IS NULL OR group_size IN ('solo', 'group', 'zvz')),
  notes       TEXT,
  favorite    INTEGER NOT NULL DEFAULT 0 CHECK (favorite IN (0, 1)),
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);

-- No foreign key to catalog_items: the catalogue is reference data that can be replaced;
-- an item missing from it is shown as unknown, never silently dropped.
CREATE TABLE build_slots (
  build_id  TEXT NOT NULL REFERENCES builds (id) ON DELETE CASCADE,
  slot      TEXT NOT NULL CHECK (
    slot IN ('main_hand', 'off_hand', 'head', 'armor', 'shoes', 'cape', 'bag', 'mount', 'food',
             'potion')
  ),
  item_id   TEXT NOT NULL,
  quality   INTEGER NOT NULL DEFAULT 1 CHECK (quality BETWEEN 1 AND 5),
  PRIMARY KEY (build_id, slot)
);

CREATE TABLE build_tags (
  build_id  TEXT NOT NULL REFERENCES builds (id) ON DELETE CASCADE,
  tag       TEXT NOT NULL CHECK (length(trim(tag)) > 0),
  position  INTEGER NOT NULL,
  PRIMARY KEY (build_id, tag)
);

-- Manual progression (masteries, specialisations…) per character. Levels are typed by the
-- user: Basile has no access to the game's character data.
CREATE TABLE progression_tracks (
  id            TEXT PRIMARY KEY,
  profile_id    TEXT NOT NULL REFERENCES player_profiles (id) ON DELETE CASCADE,
  name          TEXT NOT NULL CHECK (length(trim(name)) > 0),
  kind          TEXT NOT NULL CHECK (kind IN ('mastery', 'specialization', 'other')),
  target_level  INTEGER CHECK (target_level IS NULL OR target_level BETWEEN 1 AND 120),
  notes         TEXT,
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL
);
CREATE INDEX idx_progression_tracks_profile ON progression_tracks (profile_id);

CREATE TABLE progression_entries (
  id           TEXT PRIMARY KEY,
  track_id     TEXT NOT NULL REFERENCES progression_tracks (id) ON DELETE CASCADE,
  recorded_on  TEXT NOT NULL,
  level        INTEGER NOT NULL CHECK (level BETWEEN 0 AND 120),
  note         TEXT,
  created_at   TEXT NOT NULL
);
CREATE INDEX idx_progression_entries_track ON progression_entries (track_id, recorded_on);

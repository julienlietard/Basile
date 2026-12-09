-- Islands kept by hand: plots as a JSON array (building, crop, planting date) and a harvest log.
CREATE TABLE islands (
  id          TEXT PRIMARY KEY NOT NULL,
  profile_id  TEXT NOT NULL REFERENCES player_profiles (id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  kind        TEXT NOT NULL CHECK (kind IN ('personal', 'guild')),
  level       INTEGER CHECK (level BETWEEN 1 AND 6),
  notes       TEXT,
  plots       TEXT NOT NULL DEFAULT '[]',
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);
CREATE INDEX idx_islands_profile ON islands (profile_id);

CREATE TABLE island_harvests (
  id            TEXT PRIMARY KEY NOT NULL,
  island_id     TEXT NOT NULL REFERENCES islands (id) ON DELETE CASCADE,
  plot_id       TEXT,
  harvested_on  TEXT NOT NULL,
  item_id       TEXT NOT NULL,
  quantity      INTEGER NOT NULL CHECK (quantity > 0),
  created_at    TEXT NOT NULL
);
CREATE INDEX idx_island_harvests_island ON island_harvests (island_id, harvested_on);

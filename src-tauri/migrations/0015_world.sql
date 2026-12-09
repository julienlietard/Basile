-- World reference (game files, community extraction): zones on the world map, how they connect,
-- and the player's favourite zones (user data, in backups from version 5).

INSERT INTO data_sources (id, kind, homepage_url, status, is_official, updated_at) VALUES
    ('ao_bin_dumps_world', 'world_reference', 'https://github.com/ao-data/ao-bin-dumps', 'not_configured', 0, '2026-12-09T00:00:00Z');

CREATE TABLE world_map_zones (
  zone_id   TEXT PRIMARY KEY NOT NULL,
  name      TEXT NOT NULL,
  pvp       TEXT NOT NULL CHECK (pvp IN ('city', 'safe', 'yellow', 'red', 'black')),
  region    TEXT NOT NULL CHECK (region IN ('royal', 'outlands')),
  tier      INTEGER NULL CHECK (tier IS NULL OR tier BETWEEN 1 AND 8),
  biome     TEXT NULL,
  x         REAL NOT NULL,
  y         REAL NOT NULL,
  dungeons  INTEGER NOT NULL DEFAULT 0
);

-- Two-way connections, stored once (a < b).
CREATE TABLE world_map_links (
  a     TEXT NOT NULL,
  b     TEXT NOT NULL,
  kind  TEXT NOT NULL CHECK (kind IN ('road', 'portal')),
  PRIMARY KEY (a, b)
);

-- No foreign key: a favourite survives a reference update that renames or drops its zone.
CREATE TABLE world_favorites (
  zone_id     TEXT PRIMARY KEY NOT NULL,
  note        TEXT NOT NULL DEFAULT '',
  created_at  TEXT NOT NULL
);

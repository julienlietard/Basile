-- Meta builds.
-- Kill statistics from the official killboard: only equipment and group sizes are kept, never
-- player names or guilds. Community guides from the MetaBattle wiki: structured equipment only.

INSERT INTO data_sources (id, kind, homepage_url, status, is_official, updated_at) VALUES
    ('albion_killboard', 'meta_builds', 'https://albiononline.com/killboard', 'disabled', 1, '2026-12-09T00:00:00Z'),
    ('metabattle', 'meta_guides', 'https://metabattle.com/albion/', 'not_configured', 0, '2026-12-09T00:00:00Z');

-- Kills already read (a kill is listed again by later requests).
CREATE TABLE meta_kill_events (
  region        TEXT NOT NULL,
  event_id      INTEGER NOT NULL,
  occurred_at   TEXT NOT NULL,
  participants  INTEGER NOT NULL,
  PRIMARY KEY (region, event_id)
);

CREATE INDEX idx_meta_kill_events_time ON meta_kill_events (region, occurred_at);

-- One row per player of a kill: the winners (won = 1) and the victim (won = 0).
-- Worn slots are base items (no tier, no enchantment); consumables and mounts keep their full id.
CREATE TABLE meta_loadouts (
  region        TEXT NOT NULL,
  event_id      INTEGER NOT NULL,
  occurred_at   TEXT NOT NULL,
  size_bucket   TEXT NOT NULL CHECK (size_bucket IN ('solo', 'small', 'medium', 'large')),
  won           INTEGER NOT NULL CHECK (won IN (0, 1)),
  weapon        TEXT NOT NULL,
  signature     TEXT NOT NULL,
  tier          INTEGER NULL,
  item_power    REAL NULL,
  mount         TEXT NULL,
  potion        TEXT NULL,
  food          TEXT NULL,
  FOREIGN KEY (region, event_id) REFERENCES meta_kill_events (region, event_id) ON DELETE CASCADE
);

CREATE INDEX idx_meta_loadouts_time ON meta_loadouts (region, occurred_at);
CREATE INDEX idx_meta_loadouts_signature ON meta_loadouts (region, signature);
CREATE INDEX idx_meta_loadouts_weapon ON meta_loadouts (region, weapon);

CREATE TABLE meta_guides (
  page_id       INTEGER PRIMARY KEY NOT NULL,
  title         TEXT NOT NULL,
  url           TEXT NOT NULL,
  kind          TEXT NOT NULL CHECK (kind IN ('pve', 'pvp')),
  activities    TEXT NOT NULL,
  roles         TEXT NOT NULL,
  slots         TEXT NOT NULL,
  updated_at    TEXT NOT NULL,
  fetched_at    TEXT NOT NULL
);

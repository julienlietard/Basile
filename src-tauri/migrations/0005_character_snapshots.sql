-- Official character data (gameinfo API), kept as dated snapshots per profile.
CREATE TABLE character_snapshots (
  id             TEXT PRIMARY KEY,
  profile_id     TEXT NOT NULL REFERENCES player_profiles (id) ON DELETE CASCADE,
  game_id        TEXT NOT NULL,
  provider       TEXT NOT NULL REFERENCES data_sources (id),
  guild_name     TEXT,
  alliance_name  TEXT,
  -- CharacterStats as JSON: lifetime values only, NULL fields stay unknown.
  stats          TEXT NOT NULL,
  -- When the publisher computed the statistics; NULL if not given.
  source_time    TEXT,
  retrieved_at   TEXT NOT NULL
);
CREATE INDEX idx_character_snapshots_profile ON character_snapshots (profile_id, retrieved_at);

INSERT INTO data_sources (id, kind, homepage_url, status, is_official, updated_at) VALUES
    ('albion_gameinfo', 'character_profile', 'https://gameinfo-ams.albiononline.com', 'enabled', 1, '2026-12-09T00:00:00Z');

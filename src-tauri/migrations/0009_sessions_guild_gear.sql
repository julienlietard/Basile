-- Game capture, second part: what each worn object is worth, guild banks and play sessions.

-- Worn objects as the game described them (JSON array aligned with `equipment`: quality and
-- estimated value per slot, null when unknown).
ALTER TABLE game_character_state ADD COLUMN equipment_detail TEXT;

-- Guild banks seen by a character: informative, never counted in its net worth.
CREATE TABLE guild_bank_tabs (
  profile_id   TEXT NOT NULL REFERENCES player_profiles (id) ON DELETE CASCADE,
  zone_id      TEXT NOT NULL,
  tab_index    INTEGER NOT NULL,
  tab_name     TEXT,
  items        TEXT NOT NULL,
  observed_at  TEXT NOT NULL,
  PRIMARY KEY (profile_id, zone_id, tab_index)
);

-- A play session: from the first thing seen in game to 30 minutes without activity.
-- Fame and silver are whole values; loot is a JSON array of item stacks.
CREATE TABLE game_sessions (
  id                TEXT PRIMARY KEY NOT NULL,
  profile_id        TEXT NOT NULL REFERENCES player_profiles (id) ON DELETE CASCADE,
  started_at        TEXT NOT NULL,
  last_activity_at  TEXT NOT NULL,
  fame_start        INTEGER,
  fame_end          INTEGER,
  silver_start      INTEGER NOT NULL,
  silver_end        INTEGER NOT NULL,
  silver_looted     INTEGER NOT NULL DEFAULT 0,
  loot              TEXT NOT NULL DEFAULT '[]'
);
CREATE INDEX idx_game_sessions_profile ON game_sessions (profile_id, started_at);

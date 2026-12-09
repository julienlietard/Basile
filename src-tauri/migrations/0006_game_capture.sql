-- Data read from the game's own traffic (passive capture, opt-in) and what it needs.

-- Number the game uses for each item in its messages (`Index` in ao-bin-dumps).
ALTER TABLE catalog_items ADD COLUMN game_index INTEGER;
CREATE INDEX idx_catalog_items_game_index ON catalog_items (game_index);

-- Area names (ao-bin-dumps `formatted/world.json`), e.g. 3007 = "Bank of Martlock".
CREATE TABLE world_zones (
  zone_id  TEXT PRIMARY KEY,
  name     TEXT NOT NULL
);

-- Net worth entries written by Basile from the capture are kept apart from manual ones.
ALTER TABLE net_worth_entries ADD COLUMN source TEXT NOT NULL DEFAULT 'manual'
  CHECK (source IN ('manual', 'capture'));

-- Last state of the character seen in game (whole silver/gold; fame as sent by the game).
CREATE TABLE game_character_state (
  profile_id   TEXT PRIMARY KEY REFERENCES player_profiles (id) ON DELETE CASCADE,
  silver       INTEGER NOT NULL CHECK (silver >= 0),
  gold         INTEGER CHECK (gold IS NULL OR gold >= 0),
  fame         INTEGER CHECK (fame IS NULL OR fame >= 0),
  observed_at  TEXT NOT NULL
);

-- Latest content of each bank tab, as last opened in game. Items as JSON (BankItem list).
CREATE TABLE bank_tabs (
  profile_id   TEXT NOT NULL REFERENCES player_profiles (id) ON DELETE CASCADE,
  zone_id      TEXT NOT NULL,
  tab_index    INTEGER NOT NULL CHECK (tab_index >= 0),
  tab_name     TEXT,
  items        TEXT NOT NULL,
  observed_at  TEXT NOT NULL,
  PRIMARY KEY (profile_id, zone_id, tab_index)
);

INSERT INTO data_sources (id, kind, homepage_url, status, is_official, updated_at) VALUES
    ('albion_capture', 'game_traffic', 'local:capture', 'enabled', 0, '2026-12-09T00:00:00Z');

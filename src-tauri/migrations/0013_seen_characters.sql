-- Characters the capture saw playing on this PC without a matching profile: offered for a
-- one-click profile, like the names found in the game's settings.
CREATE TABLE seen_characters (
  name          TEXT PRIMARY KEY NOT NULL COLLATE NOCASE,
  last_seen_at  TEXT NOT NULL
);

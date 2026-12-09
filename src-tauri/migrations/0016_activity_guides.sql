-- Personal guides per activity, written by the player (user data, in backups from version 6).
-- Lists (checklist, tags, linked builds and zones) are small JSON arrays kept with the guide.
CREATE TABLE activity_guides (
  id           TEXT PRIMARY KEY NOT NULL,
  title        TEXT NOT NULL,
  activity     TEXT NOT NULL,
  summary      TEXT,
  body         TEXT,
  checklist    TEXT NOT NULL DEFAULT '[]',
  tags         TEXT NOT NULL DEFAULT '[]',
  build_ids    TEXT NOT NULL DEFAULT '[]',
  zone_ids     TEXT NOT NULL DEFAULT '[]',
  source       TEXT,
  verified_on  TEXT,
  favorite     INTEGER NOT NULL DEFAULT 0,
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL
);
CREATE INDEX idx_activity_guides_activity ON activity_guides (activity);

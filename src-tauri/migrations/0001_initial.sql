-- Basile — initial schema.
-- Conventions:
--   * ids are TEXT (UUID v4) except fixed reference keys (settings, widgets, data sources);
--   * every timestamp is TEXT in RFC 3339 / ISO 8601 UTC, e.g. 2026-12-08T22:41:03.123Z;
--   * NULL means "unknown / not provided", never zero;
--   * migrations are additive: never drop or rewrite user data in later migrations.

CREATE TABLE player_profiles (
    id                     TEXT PRIMARY KEY NOT NULL,
    character_name         TEXT NOT NULL CHECK (length(trim(character_name)) BETWEEN 1 AND 64),
    region                 TEXT NOT NULL CHECK (region IN ('europe', 'americas', 'asia')),
    external_character_id  TEXT NULL,
    guild_name             TEXT NULL,
    notes                  TEXT NULL,
    -- 'manual' for user-entered data. Future imports will record their provider here
    -- and per-field provenance will be added in a dedicated table.
    data_origin            TEXT NOT NULL DEFAULT 'manual',
    created_at             TEXT NOT NULL,
    updated_at             TEXT NOT NULL
);

CREATE TABLE user_settings (
    key         TEXT PRIMARY KEY NOT NULL,
    value       TEXT NOT NULL, -- JSON encoded value
    updated_at  TEXT NOT NULL
);

CREATE TABLE goals (
    id                TEXT PRIMARY KEY NOT NULL,
    profile_id        TEXT NOT NULL REFERENCES player_profiles (id) ON DELETE CASCADE,
    title             TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 120),
    description       TEXT NULL,
    category          TEXT NOT NULL CHECK (category IN
                        ('economy', 'combat', 'gathering', 'crafting', 'progression', 'exploration', 'other')),
    status            TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed')),
    progress_current  INTEGER NULL CHECK (progress_current IS NULL OR progress_current >= 0),
    progress_target   INTEGER NULL CHECK (progress_target IS NULL OR progress_target > 0),
    due_date          TEXT NULL, -- calendar date YYYY-MM-DD (no time zone)
    created_at        TEXT NOT NULL,
    updated_at        TEXT NOT NULL,
    completed_at      TEXT NULL
);

CREATE INDEX idx_goals_profile_status ON goals (profile_id, status);

CREATE TABLE dashboard_widgets (
    widget_key  TEXT PRIMARY KEY NOT NULL,
    position    INTEGER NOT NULL,
    enabled     INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
    updated_at  TEXT NOT NULL
);

INSERT INTO dashboard_widgets (widget_key, position, enabled, updated_at) VALUES
    ('profile',      0, 1, '2026-01-01T00:00:00Z'),
    ('goals',        1, 1, '2026-01-01T00:00:00Z'),
    ('shortcuts',    2, 1, '2026-01-01T00:00:00Z'),
    ('data_sources', 3, 1, '2026-01-01T00:00:00Z');

CREATE TABLE data_sources (
    id               TEXT PRIMARY KEY NOT NULL,
    kind             TEXT NOT NULL,          -- e.g. 'market_prices', 'item_catalog'
    homepage_url     TEXT NOT NULL,
    status           TEXT NOT NULL CHECK (status IN ('not_configured', 'enabled', 'disabled')),
    is_official      INTEGER NOT NULL DEFAULT 0 CHECK (is_official IN (0, 1)),
    last_success_at  TEXT NULL,
    last_error       TEXT NULL,
    updated_at       TEXT NOT NULL
);

-- Candidate sources are listed but NOT configured: no adapter exists yet (phase 2).
INSERT INTO data_sources (id, kind, homepage_url, status, is_official, updated_at) VALUES
    ('albion_data_project', 'market_prices', 'https://www.albion-online-data.com/', 'not_configured', 0, '2026-01-01T00:00:00Z');

CREATE TABLE sync_runs (
    id             TEXT PRIMARY KEY NOT NULL,
    source_id      TEXT NOT NULL REFERENCES data_sources (id) ON DELETE CASCADE,
    started_at     TEXT NOT NULL,
    finished_at    TEXT NULL,
    status         TEXT NOT NULL CHECK (status IN ('running', 'succeeded', 'failed')),
    items_count    INTEGER NULL,
    error_message  TEXT NULL
);

CREATE INDEX idx_sync_runs_source ON sync_runs (source_id, started_at DESC);

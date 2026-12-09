-- Basile — phase 2: item catalogue, market caches and manual net worth.
-- Same conventions as 0001: UTC RFC 3339 timestamps, NULL = unknown (never zero), additive only.

-- Reference catalogue downloaded on demand from ao-data/ao-bin-dumps (community, not official).
-- Replaced as a whole on each import; it holds no user data.
CREATE TABLE catalog_items (
    item_id      TEXT PRIMARY KEY NOT NULL,   -- game UniqueName incl. enchantment, e.g. T4_BAG@1
    base_id      TEXT NOT NULL,               -- UniqueName without the @n suffix
    tier         INTEGER NULL CHECK (tier IS NULL OR tier BETWEEN 1 AND 8),
    enchantment  INTEGER NOT NULL DEFAULT 0 CHECK (enchantment BETWEEN 0 AND 4),
    name_en      TEXT NULL,
    name_fr      TEXT NULL,
    search_text  TEXT NOT NULL                -- lower-case, accent-free names + id
);

CREATE INDEX idx_catalog_items_base ON catalog_items (base_id);
CREATE INDEX idx_catalog_items_tier ON catalog_items (tier, enchantment);

-- Last known market prices per region / item / location / quality.
-- Each price carries its own observation date at the source; retrieved_at is when Basile fetched it.
CREATE TABLE market_prices (
    region             TEXT NOT NULL CHECK (region IN ('europe', 'americas', 'asia')),
    item_id            TEXT NOT NULL,
    location           TEXT NOT NULL,
    quality            INTEGER NOT NULL CHECK (quality BETWEEN 1 AND 5),
    sell_price_min     INTEGER NULL CHECK (sell_price_min IS NULL OR sell_price_min > 0),
    sell_price_min_at  TEXT NULL,
    sell_price_max     INTEGER NULL CHECK (sell_price_max IS NULL OR sell_price_max > 0),
    sell_price_max_at  TEXT NULL,
    buy_price_min      INTEGER NULL CHECK (buy_price_min IS NULL OR buy_price_min > 0),
    buy_price_min_at   TEXT NULL,
    buy_price_max      INTEGER NULL CHECK (buy_price_max IS NULL OR buy_price_max > 0),
    buy_price_max_at   TEXT NULL,
    provider           TEXT NOT NULL REFERENCES data_sources (id),
    retrieved_at       TEXT NOT NULL,
    PRIMARY KEY (region, item_id, location, quality)
);

-- Price history points (average price and volume per period).
CREATE TABLE market_history (
    region        TEXT NOT NULL CHECK (region IN ('europe', 'americas', 'asia')),
    item_id       TEXT NOT NULL,
    location      TEXT NOT NULL,
    quality       INTEGER NOT NULL CHECK (quality BETWEEN 1 AND 5),
    time_scale    INTEGER NOT NULL CHECK (time_scale IN (1, 6, 24)),
    observed_at   TEXT NOT NULL,
    avg_price     INTEGER NOT NULL CHECK (avg_price > 0),
    item_count    INTEGER NOT NULL CHECK (item_count >= 0),
    provider      TEXT NOT NULL REFERENCES data_sources (id),
    retrieved_at  TEXT NOT NULL,
    PRIMARY KEY (region, item_id, location, quality, time_scale, observed_at)
);

-- Manual net worth snapshots entered by the user (never modified by a sync).
CREATE TABLE net_worth_entries (
    id               TEXT PRIMARY KEY NOT NULL,
    profile_id       TEXT NOT NULL REFERENCES player_profiles (id) ON DELETE CASCADE,
    recorded_on      TEXT NOT NULL,           -- calendar date YYYY-MM-DD
    liquid_silver    INTEGER NOT NULL CHECK (liquid_silver >= 0),
    assets_estimate  INTEGER NULL CHECK (assets_estimate IS NULL OR assets_estimate >= 0),
    note             TEXT NULL,
    created_at       TEXT NOT NULL,
    updated_at       TEXT NOT NULL
);

CREATE INDEX idx_net_worth_profile_date ON net_worth_entries (profile_id, recorded_on);

-- Adapters now exist for these community sources (still not official).
UPDATE data_sources SET status = 'enabled', updated_at = '2026-12-09T00:00:00Z'
    WHERE id = 'albion_data_project' AND status = 'not_configured';

INSERT INTO data_sources (id, kind, homepage_url, status, is_official, updated_at) VALUES
    ('ao_bin_dumps', 'item_catalog', 'https://github.com/ao-data/ao-bin-dumps', 'enabled', 0, '2026-12-09T00:00:00Z');

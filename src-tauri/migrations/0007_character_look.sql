-- What the capture shows of the character itself: health and energy at the last zone change
-- (JSON object) and the equipped items (JSON array of in-game item numbers, game slot order).
ALTER TABLE game_character_state ADD COLUMN vitals TEXT;
ALTER TABLE game_character_state ADD COLUMN equipment TEXT;
ALTER TABLE game_character_state ADD COLUMN equipment_observed_at TEXT;

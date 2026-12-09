-- Crafting and refining recipes, imported with the item catalogue (replaced at each import).
-- One row per item and alternative; ingredients as a JSON array of { itemId, count, returnable }.
CREATE TABLE item_recipes (
  item_id      TEXT NOT NULL,
  variant      INTEGER NOT NULL,
  amount       INTEGER NOT NULL,
  silver       INTEGER NOT NULL,
  focus        INTEGER,
  item_value   INTEGER,
  ingredients  TEXT NOT NULL,
  PRIMARY KEY (item_id, variant)
);

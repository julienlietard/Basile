//! Crafting and refining recipes from the game data (ao-bin-dumps `items.json`), and the views
//! the simulator reads. The simulation itself (return rates, costs) runs in the interface: it
//! depends only on these facts and on cached market prices.

use serde::{Deserialize, Serialize};

use super::item::CatalogItem;

/// One ingredient of a recipe.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Ingredient {
    /// Catalogue id (`T4_PLANKS`, `T4_METALBAR_LEVEL1@1`).
    pub item_id: String,
    pub count: i64,
    /// Whether the resource return rate applies (artefacts, tokens and the like: not returned).
    pub returnable: bool,
}

/// One way of crafting an item (some items have alternatives, e.g. with a faction token).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Recipe {
    pub item_id: String,
    /// Index of the alternative, from 0.
    pub variant: u32,
    /// Items produced by one craft (potions and food: several).
    pub amount: i64,
    /// Silver asked by the game per craft (rarely more than 0).
    pub silver: i64,
    /// Base focus cost of one craft, before the player's specialisation reductions.
    pub focus: Option<i64>,
    /// Sum of the ingredients' item values: the base of the station usage fee. `None` when an
    /// ingredient has no known value.
    pub item_value: Option<i64>,
    pub ingredients: Vec<Ingredient>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IngredientView {
    #[serde(flatten)]
    pub ingredient: Ingredient,
    /// `None` when the catalogue does not know this id.
    pub item: Option<CatalogItem>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecipeView {
    pub variant: u32,
    pub amount: i64,
    pub silver: i64,
    pub focus: Option<i64>,
    pub item_value: Option<i64>,
    pub ingredients: Vec<IngredientView>,
}

/// An item and every way to craft it (empty when it cannot be crafted).
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CraftingView {
    pub item: CatalogItem,
    pub recipes: Vec<RecipeView>,
}

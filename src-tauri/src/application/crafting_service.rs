//! What the crafting simulator needs from the backend: an item's recipes with the catalogue
//! entry of each ingredient. Prices come from the market cache (see `market_service`).

use sqlx::SqlitePool;

use crate::{
    domain::{
        crafting::{CraftingView, IngredientView, RecipeView},
        item::ItemId,
    },
    error::{AppError, AppResult},
    infrastructure::database::{catalog_repo, recipe_repo},
};

/// An item and every way to craft it.
pub async fn crafting(pool: &SqlitePool, item_id: &str) -> AppResult<CraftingView> {
    let id = ItemId::parse(item_id)?;
    let mut conn = pool.acquire().await?;
    let item = catalog_repo::find(&mut conn, &id.full)
        .await?
        .ok_or(AppError::NotFound { entity: "item" })?;
    let mut recipes = Vec::new();
    for recipe in recipe_repo::for_item(&mut conn, &id.full).await? {
        let mut ingredients = Vec::with_capacity(recipe.ingredients.len());
        for ingredient in recipe.ingredients {
            let item = catalog_repo::find(&mut conn, &ingredient.item_id).await?;
            ingredients.push(IngredientView { ingredient, item });
        }
        recipes.push(RecipeView {
            variant: recipe.variant,
            amount: recipe.amount,
            silver: recipe.silver,
            focus: recipe.focus,
            item_value: recipe.item_value,
            ingredients,
        });
    }
    Ok(CraftingView { item, recipes })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::application::{
        catalog_service::{self, fakes::FixtureCatalog},
        test_support,
    };

    #[tokio::test]
    async fn an_item_comes_with_its_recipes_and_named_ingredients() {
        let pool = test_support::pool().await;
        catalog_service::import(&pool, &FixtureCatalog { fail: false }).await.unwrap();
        let bag = crafting(&pool, "T4_BAG").await.unwrap();
        assert_eq!(bag.recipes.len(), 1);
        let r = &bag.recipes[0];
        assert_eq!((r.amount, r.focus, r.item_value), (1, Some(858), Some(8 * 16 + 8 * 16)));
        assert_eq!(r.ingredients[0].ingredient.item_id, "T4_CLOTH");
        assert!(r.ingredients[0].ingredient.returnable);

        // Enchanted variant: its own recipe, with enchanted resources.
        let enchanted = crafting(&pool, "T4_BAG@1").await.unwrap();
        assert_eq!(enchanted.recipes[0].ingredients[0].ingredient.item_id, "T4_CLOTH_LEVEL1@1");
        assert_eq!(enchanted.recipes[0].item_value, None, "unknown resource value");

        // Not craftable: no recipe, not an error.
        let ore = crafting(&pool, "T4_ORE_LEVEL1@1").await.unwrap();
        assert!(ore.recipes.is_empty());
        assert!(matches!(crafting(&pool, "T9_NOTHING").await, Err(AppError::NotFound { .. })));
    }
}

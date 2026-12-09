//! Crafting recipes, replaced with the catalogue.

use sqlx::{FromRow, SqliteConnection};

use crate::{domain::crafting::Recipe, error::AppResult};

pub async fn replace_all(conn: &mut SqliteConnection, recipes: &[Recipe]) -> AppResult<()> {
    sqlx::query("DELETE FROM item_recipes").execute(&mut *conn).await?;
    for r in recipes {
        sqlx::query(
            "INSERT INTO item_recipes (item_id, variant, amount, silver, focus, item_value, \
             ingredients) VALUES (?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(&r.item_id)
        .bind(i64::from(r.variant))
        .bind(r.amount)
        .bind(r.silver)
        .bind(r.focus)
        .bind(r.item_value)
        .bind(serde_json::to_string(&r.ingredients)?)
        .execute(&mut *conn)
        .await?;
    }
    Ok(())
}

#[derive(FromRow)]
struct Row {
    item_id: String,
    variant: i64,
    amount: i64,
    silver: i64,
    focus: Option<i64>,
    item_value: Option<i64>,
    ingredients: String,
}

/// The ways to craft an item, in alternative order (none when it cannot be crafted).
pub async fn for_item(conn: &mut SqliteConnection, item_id: &str) -> AppResult<Vec<Recipe>> {
    let rows: Vec<Row> = sqlx::query_as(
        "SELECT item_id, variant, amount, silver, focus, item_value, ingredients \
         FROM item_recipes WHERE item_id = ? ORDER BY variant",
    )
    .bind(item_id)
    .fetch_all(conn)
    .await?;
    rows.into_iter()
        .map(|r| {
            Ok(Recipe {
                ingredients: serde_json::from_str(&r.ingredients)?,
                item_id: r.item_id,
                variant: u32::try_from(r.variant).unwrap_or(0),
                amount: r.amount,
                silver: r.silver,
                focus: r.focus,
                item_value: r.item_value,
            })
        })
        .collect()
}

pub async fn count(conn: &mut SqliteConnection) -> AppResult<i64> {
    Ok(sqlx::query_scalar("SELECT COUNT(DISTINCT item_id) FROM item_recipes")
        .fetch_one(conn)
        .await?)
}

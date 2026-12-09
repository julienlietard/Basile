use std::collections::HashMap;

use sqlx::{FromRow, SqliteConnection};

use super::catalog_repo::{ItemRow, item_columns};
use crate::{
    domain::{
        build::{Build, BuildContent, BuildInput, BuildSlot, GroupSize},
        item::{CatalogItem, EquipmentSlot},
    },
    error::AppResult,
};

#[derive(FromRow)]
struct BuildRow {
    id: String,
    name: String,
    content: String,
    group_size: Option<String>,
    notes: Option<String>,
    favorite: i64,
    created_at: String,
    updated_at: String,
}

#[derive(FromRow)]
struct SlotRow {
    build_id: String,
    slot: String,
    item_id: String,
    quality: i64,
}

#[derive(FromRow)]
struct TagRow {
    build_id: String,
    tag: String,
}

macro_rules! select_builds {
    ($clause:literal) => {
        concat!(
            "SELECT id, name, content, group_size, notes, favorite, created_at, updated_at ",
            "FROM builds ",
            $clause
        )
    };
}

/// Assembles builds with their slots (and catalogue entries) and tags.
async fn hydrate(conn: &mut SqliteConnection, rows: Vec<BuildRow>) -> AppResult<Vec<Build>> {
    if rows.is_empty() {
        return Ok(Vec::new());
    }
    // Builds are few (a personal library): loading every slot and tag is simpler than IN lists.
    let slots: Vec<SlotRow> = sqlx::query_as(
        "SELECT build_id, slot, item_id, quality FROM build_slots ORDER BY build_id",
    )
    .fetch_all(&mut *conn)
    .await?;
    let tags: Vec<TagRow> =
        sqlx::query_as("SELECT build_id, tag FROM build_tags ORDER BY build_id, position")
            .fetch_all(&mut *conn)
            .await?;
    let items: Vec<ItemRow> = sqlx::query_as(concat!(
        "SELECT ",
        item_columns!(),
        " FROM catalog_items WHERE item_id IN (SELECT DISTINCT item_id FROM build_slots)"
    ))
    .fetch_all(&mut *conn)
    .await?;
    let items: HashMap<String, CatalogItem> =
        items.into_iter().map(CatalogItem::from).map(|i| (i.item_id.clone(), i)).collect();

    let mut slots_by_build: HashMap<String, Vec<BuildSlot>> = HashMap::new();
    for s in slots {
        let Some(slot) = EquipmentSlot::from_key(&s.slot) else { continue };
        slots_by_build.entry(s.build_id).or_default().push(BuildSlot {
            slot,
            item: items.get(&s.item_id).cloned(),
            item_id: s.item_id,
            quality: u8::try_from(s.quality).unwrap_or(1),
        });
    }
    let mut tags_by_build: HashMap<String, Vec<String>> = HashMap::new();
    for t in tags {
        tags_by_build.entry(t.build_id).or_default().push(t.tag);
    }

    Ok(rows
        .into_iter()
        .map(|r| {
            let mut slots = slots_by_build.remove(&r.id).unwrap_or_default();
            slots.sort_by_key(|s| s.slot);
            Build {
                tags: tags_by_build.remove(&r.id).unwrap_or_default(),
                slots,
                content: BuildContent::from_key(&r.content).unwrap_or(BuildContent::Other),
                group_size: r.group_size.as_deref().and_then(GroupSize::from_key),
                favorite: r.favorite != 0,
                id: r.id,
                name: r.name,
                notes: r.notes,
                created_at: r.created_at,
                updated_at: r.updated_at,
            }
        })
        .collect())
}

/// Favourites first, then most recently updated.
pub async fn list(conn: &mut SqliteConnection) -> AppResult<Vec<Build>> {
    let rows: Vec<BuildRow> =
        sqlx::query_as(select_builds!("ORDER BY favorite DESC, updated_at DESC, name"))
            .fetch_all(&mut *conn)
            .await?;
    hydrate(conn, rows).await
}

pub async fn find(conn: &mut SqliteConnection, id: &str) -> AppResult<Option<Build>> {
    let rows: Vec<BuildRow> =
        sqlx::query_as(select_builds!("WHERE id = ?")).bind(id).fetch_all(&mut *conn).await?;
    Ok(hydrate(conn, rows).await?.pop())
}

async fn write_children(
    conn: &mut SqliteConnection,
    id: &str,
    input: &BuildInput,
) -> AppResult<()> {
    sqlx::query("DELETE FROM build_slots WHERE build_id = ?").bind(id).execute(&mut *conn).await?;
    sqlx::query("DELETE FROM build_tags WHERE build_id = ?").bind(id).execute(&mut *conn).await?;
    for s in &input.slots {
        sqlx::query(
            "INSERT INTO build_slots (build_id, slot, item_id, quality) VALUES (?, ?, ?, ?)",
        )
        .bind(id)
        .bind(s.slot.key())
        .bind(&s.item_id)
        .bind(i64::from(s.quality))
        .execute(&mut *conn)
        .await?;
    }
    for (position, tag) in input.tags.iter().enumerate() {
        sqlx::query("INSERT INTO build_tags (build_id, tag, position) VALUES (?, ?, ?)")
            .bind(id)
            .bind(tag)
            .bind(position as i64)
            .execute(&mut *conn)
            .await?;
    }
    Ok(())
}

pub struct NewBuild<'a> {
    pub id: &'a str,
    pub input: &'a BuildInput,
    pub favorite: bool,
    pub created_at: &'a str,
    pub updated_at: &'a str,
}

pub async fn insert(conn: &mut SqliteConnection, b: NewBuild<'_>) -> AppResult<()> {
    sqlx::query(
        "INSERT INTO builds (id, name, content, group_size, notes, favorite, created_at, \
           updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(b.id)
    .bind(&b.input.name)
    .bind(b.input.content.key())
    .bind(b.input.group_size.map(GroupSize::key))
    .bind(&b.input.notes)
    .bind(i64::from(b.favorite))
    .bind(b.created_at)
    .bind(b.updated_at)
    .execute(&mut *conn)
    .await?;
    write_children(conn, b.id, b.input).await
}

pub async fn update(
    conn: &mut SqliteConnection,
    id: &str,
    input: &BuildInput,
    updated_at: &str,
) -> AppResult<bool> {
    let result = sqlx::query(
        "UPDATE builds SET name = ?, content = ?, group_size = ?, notes = ?, updated_at = ? \
         WHERE id = ?",
    )
    .bind(&input.name)
    .bind(input.content.key())
    .bind(input.group_size.map(GroupSize::key))
    .bind(&input.notes)
    .bind(updated_at)
    .bind(id)
    .execute(&mut *conn)
    .await?;
    if result.rows_affected() != 1 {
        return Ok(false);
    }
    write_children(conn, id, input).await?;
    Ok(true)
}

/// Favourite is a view preference: it does not change `updated_at`.
pub async fn set_favorite(
    conn: &mut SqliteConnection,
    id: &str,
    favorite: bool,
) -> AppResult<bool> {
    let result = sqlx::query("UPDATE builds SET favorite = ? WHERE id = ?")
        .bind(i64::from(favorite))
        .bind(id)
        .execute(conn)
        .await?;
    Ok(result.rows_affected() == 1)
}

pub async fn delete(conn: &mut SqliteConnection, id: &str) -> AppResult<bool> {
    let result = sqlx::query("DELETE FROM builds WHERE id = ?").bind(id).execute(conn).await?;
    Ok(result.rows_affected() == 1)
}

pub async fn delete_all(conn: &mut SqliteConnection) -> AppResult<()> {
    sqlx::query("DELETE FROM builds").execute(conn).await?;
    Ok(())
}

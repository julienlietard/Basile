//! Official Albion Online render service (Sandbox Interactive): item icons as PNG.
//! `https://render.albiononline.com/v1/item/{UniqueName}.png?quality=&size=`.
//! See docs/DATA_SOURCES.md. Icons are cached on disk by `icon_service`.

use std::time::Duration;

use reqwest::Client;
use tokio::sync::Semaphore;

use super::http::{self, Throttle};
use crate::{
    application::ports::IconSource,
    domain::item::ItemId,
    error::{AppError, AppResult},
};

pub const RENDER_SOURCE_ID: &str = "albion_render";
const BASE_URL: &str = "https://render.albiononline.com";
/// Square size in pixels: sharp at 64 CSS px on a 2× display, ~10–20 KB per icon.
pub const ICON_SIZE: u32 = 128;
const TIMEOUT: Duration = Duration::from_secs(15);
const MAX_BODY: usize = 512 * 1024;
/// A list of results asks for dozens of icons at once: a few at a time is enough.
const PARALLEL: usize = 4;
const PNG_SIGNATURE: &[u8] = b"\x89PNG\r\n\x1a\n";

pub struct RenderClient {
    client: Client,
    throttle: Throttle,
    slots: Semaphore,
    base: String,
}

impl RenderClient {
    pub fn new(user_agent: &str) -> AppResult<Self> {
        Ok(Self {
            client: http::build_client(user_agent, TIMEOUT)?,
            throttle: Throttle::new(Duration::from_millis(50)),
            slots: Semaphore::new(PARALLEL),
            base: BASE_URL.to_owned(),
        })
    }

    #[cfg(test)]
    pub fn for_test(base: &str) -> Self {
        Self {
            client: http::build_client("Basile-test", Duration::from_secs(5)).unwrap(),
            throttle: Throttle::new(Duration::from_millis(1)),
            slots: Semaphore::new(PARALLEL),
            base: base.to_owned(),
        }
    }
}

/// Only PNG images are accepted: anything else is never written to disk or shown.
pub fn check_png(body: Vec<u8>) -> AppResult<Vec<u8>> {
    if body.starts_with(PNG_SIGNATURE) {
        Ok(body)
    } else {
        Err(AppError::Provider("render service did not return a PNG image".into()))
    }
}

impl IconSource for RenderClient {
    fn source_id(&self) -> &'static str {
        RENDER_SOURCE_ID
    }

    async fn item_icon(&self, item: &ItemId, quality: u8) -> AppResult<Option<Vec<u8>>> {
        let _slot = self
            .slots
            .acquire()
            .await
            .map_err(|_| AppError::Network("icon downloads stopped".into()))?;
        // `item.full` is validated as [A-Z0-9_@]: safe in a URL path.
        let url = format!("{}/v1/item/{}.png", self.base, item.full);
        let query = [("quality", quality.to_string()), ("size", ICON_SIZE.to_string())];
        match http::get_optional(&self.client, &self.throttle, &url, &query).await? {
            None => Ok(None),
            Some(response) => check_png(http::read_bytes(response, MAX_BODY).await?).map(Some),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::infrastructure::integrations::http::test_server;

    fn png() -> Vec<u8> {
        let mut body = PNG_SIGNATURE.to_vec();
        body.extend_from_slice(b"rest-of-image");
        body
    }

    #[tokio::test]
    async fn downloads_png_and_maps_404_to_none() {
        let (base, server) = test_server::serve(vec![
            test_server::response("200 OK", &[("Content-Type", "image/png")], &png()),
            test_server::response("404 Not Found", &[], b"{}"),
            test_server::response("200 OK", &[("Content-Type", "text/html")], b"<html>"),
        ])
        .await;
        let client = RenderClient::for_test(&base);
        let bag = ItemId::parse("T4_BAG@1").unwrap();
        assert_eq!(client.item_icon(&bag, 2).await.unwrap(), Some(png()));
        assert_eq!(client.item_icon(&bag, 1).await.unwrap(), None);
        assert!(matches!(client.item_icon(&bag, 1).await, Err(AppError::Provider(_))));

        let requests = server.await.unwrap();
        let line = requests[0].lines().next().unwrap();
        assert!(line.starts_with("GET /v1/item/T4_BAG@1.png?quality=2&size=128"), "{line}");
    }

    /// Manual check against the real service: `cargo test live_ -- --ignored`.
    #[tokio::test]
    #[ignore = "calls the Internet"]
    async fn live_render_icon() {
        let client = RenderClient::new("Basile-dev-check").unwrap();
        let icon = client.item_icon(&ItemId::parse("T4_BAG").unwrap(), 1).await.unwrap();
        println!("{} bytes", icon.as_ref().map_or(0, Vec::len));
        assert!(icon.is_some());
        let none = client.item_icon(&ItemId::parse("T4_NOT_AN_ITEM").unwrap(), 1).await.unwrap();
        assert!(none.is_none());
    }
}

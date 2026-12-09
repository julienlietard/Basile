//! Shared HTTP plumbing for read-only public APIs: gzip, bounded timeouts,
//! one retry on transient failures, client-side pacing and strict 429 handling.

use std::time::{Duration, SystemTime, UNIX_EPOCH};

use reqwest::{Client, Response, StatusCode, header::HeaderMap};
use tokio::{sync::Mutex, time::Instant};

use crate::error::{AppError, AppResult};

/// Default wait after a 429 when the provider gives no usable reset header.
const DEFAULT_BACKOFF_SECS: u64 = 60;
const MAX_BACKOFF_SECS: u64 = 15 * 60;
const RETRY_DELAY: Duration = Duration::from_millis(800);

pub fn build_client(user_agent: &str, timeout: Duration) -> AppResult<Client> {
    // The `gzip` feature makes reqwest send `Accept-Encoding: gzip` and decode responses,
    // which providers such as AODP require to apply their normal rate limits.
    Client::builder()
        .user_agent(user_agent)
        .connect_timeout(Duration::from_secs(10))
        .timeout(timeout)
        .https_only(!cfg!(test))
        .build()
        .map_err(|e| AppError::Network(format!("cannot build HTTP client: {e}")))
}

/// Serialises requests to one host: a minimum interval between requests and a hard
/// block after a 429, during which no request leaves the machine.
pub struct Throttle {
    min_interval: Duration,
    state: Mutex<ThrottleState>,
}

struct ThrottleState {
    next_allowed: Option<Instant>,
    blocked_until: Option<Instant>,
}

impl Throttle {
    pub fn new(min_interval: Duration) -> Self {
        Self {
            min_interval,
            state: Mutex::new(ThrottleState { next_allowed: None, blocked_until: None }),
        }
    }

    async fn acquire(&self) -> AppResult<()> {
        let mut state = self.state.lock().await;
        let now = Instant::now();
        if let Some(until) = state.blocked_until {
            if until > now {
                let secs = (until - now).as_secs_f64().ceil() as u64;
                return Err(AppError::RateLimited { retry_after_secs: secs.max(1) });
            }
            state.blocked_until = None;
        }
        if let Some(next) = state.next_allowed
            && next > now
        {
            tokio::time::sleep_until(next).await;
        }
        state.next_allowed = Some(Instant::now() + self.min_interval);
        Ok(())
    }

    async fn block_for(&self, secs: u64) {
        let mut state = self.state.lock().await;
        state.blocked_until = Some(Instant::now() + Duration::from_secs(secs));
    }
}

/// Seconds to wait after a 429, from `RateLimit-Reset` (epoch seconds or delta) or `Retry-After`.
pub fn backoff_from_headers(headers: &HeaderMap) -> u64 {
    let read = |name: &str| -> Option<u64> {
        headers.get(name)?.to_str().ok()?.trim().parse::<u64>().ok()
    };
    let now = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
    let secs = match read("ratelimit-reset").or_else(|| read("retry-after")) {
        // Large values are absolute epoch timestamps; small ones are relative delays.
        Some(value) if value > 1_000_000_000 => value.saturating_sub(now),
        Some(value) => value,
        None => DEFAULT_BACKOFF_SECS,
    };
    secs.clamp(1, MAX_BACKOFF_SECS)
}

fn network_error(err: &reqwest::Error) -> AppError {
    let kind = if err.is_timeout() {
        "timeout"
    } else if err.is_connect() {
        "connection failed"
    } else {
        "request failed"
    };
    AppError::Network(format!("{kind}: {err}"))
}

/// GET with at most one retry (network failure or 5xx). 429 is never retried.
pub async fn get(
    client: &Client,
    throttle: &Throttle,
    url: &str,
    query: &[(&str, String)],
) -> AppResult<Response> {
    send(client, throttle, url, query, false)
        .await?
        .ok_or_else(|| AppError::Provider("HTTP 404 Not Found".into()))
}

/// Same as [`get`], but a 404 is an expected answer (`None`) rather than an error.
pub async fn get_optional(
    client: &Client,
    throttle: &Throttle,
    url: &str,
    query: &[(&str, String)],
) -> AppResult<Option<Response>> {
    send(client, throttle, url, query, true).await
}

async fn send(
    client: &Client,
    throttle: &Throttle,
    url: &str,
    query: &[(&str, String)],
    allow_not_found: bool,
) -> AppResult<Option<Response>> {
    let mut attempt = 0;
    loop {
        attempt += 1;
        throttle.acquire().await?;
        let result = client.get(url).query(query).send().await;
        let response = match result {
            Ok(response) => response,
            Err(err) if attempt < 2 && (err.is_timeout() || err.is_connect()) => {
                log::warn!("GET {url} failed ({err}), retrying once");
                tokio::time::sleep(RETRY_DELAY).await;
                continue;
            }
            Err(err) => return Err(network_error(&err)),
        };

        let status = response.status();
        if status == StatusCode::TOO_MANY_REQUESTS {
            let secs = backoff_from_headers(response.headers());
            log::warn!("GET {url} rate limited, backing off {secs}s");
            throttle.block_for(secs).await;
            return Err(AppError::RateLimited { retry_after_secs: secs });
        }
        if status.is_server_error() && attempt < 2 {
            log::warn!("GET {url} returned {status}, retrying once");
            tokio::time::sleep(RETRY_DELAY).await;
            continue;
        }
        if allow_not_found && status == StatusCode::NOT_FOUND {
            return Ok(None);
        }
        if !status.is_success() {
            return Err(AppError::Provider(format!("HTTP {status}")));
        }
        return Ok(Some(response));
    }
}

pub async fn read_bytes(response: Response, max_bytes: usize) -> AppResult<Vec<u8>> {
    if let Some(len) = response.content_length()
        && len as usize > max_bytes
    {
        return Err(AppError::Provider(format!("response too large ({len} bytes)")));
    }
    let bytes = response.bytes().await.map_err(|e| network_error(&e))?;
    if bytes.len() > max_bytes {
        return Err(AppError::Provider(format!("response too large ({} bytes)", bytes.len())));
    }
    Ok(bytes.to_vec())
}

/// Minimal loopback HTTP server for transport tests (no Internet access).
#[cfg(test)]
pub mod test_server {
    use tokio::{
        io::{AsyncReadExt, AsyncWriteExt},
        net::TcpListener,
    };

    /// Serves the given raw HTTP responses, one per connection, in order.
    /// Returns the base URL (`http://127.0.0.1:<port>`) and the request lines received.
    pub async fn serve(responses: Vec<Vec<u8>>) -> (String, tokio::task::JoinHandle<Vec<String>>) {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        let handle = tokio::spawn(async move {
            let mut requests = Vec::new();
            for response in responses {
                let (mut socket, _) = listener.accept().await.unwrap();
                let mut buf = vec![0u8; 8192];
                let n = socket.read(&mut buf).await.unwrap();
                requests.push(String::from_utf8_lossy(&buf[..n]).to_string());
                socket.write_all(&response).await.unwrap();
                socket.shutdown().await.ok();
            }
            requests
        });
        (format!("http://{addr}"), handle)
    }

    pub fn response(status: &str, headers: &[(&str, &str)], body: &[u8]) -> Vec<u8> {
        let mut out =
            format!("HTTP/1.1 {status}\r\nContent-Length: {}\r\nConnection: close\r\n", body.len());
        for (name, value) in headers {
            out.push_str(&format!("{name}: {value}\r\n"));
        }
        out.push_str("\r\n");
        let mut bytes = out.into_bytes();
        bytes.extend_from_slice(body);
        bytes
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use reqwest::header::HeaderValue;

    #[test]
    fn backoff_reads_epoch_or_delta_and_is_bounded() {
        let mut headers = HeaderMap::new();
        assert_eq!(backoff_from_headers(&headers), DEFAULT_BACKOFF_SECS);

        headers.insert("retry-after", HeaderValue::from_static("30"));
        assert_eq!(backoff_from_headers(&headers), 30);

        let now = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_secs();
        headers.insert("ratelimit-reset", HeaderValue::from_str(&(now + 120).to_string()).unwrap());
        let secs = backoff_from_headers(&headers);
        assert!((119..=120).contains(&secs), "{secs}");

        headers.insert("ratelimit-reset", HeaderValue::from_static("999999"));
        assert_eq!(backoff_from_headers(&headers), MAX_BACKOFF_SECS);
    }

    #[tokio::test]
    async fn rate_limit_blocks_further_requests_without_network() {
        let (base, server) = test_server::serve(vec![test_server::response(
            "429 Too Many Requests",
            &[("Retry-After", "42")],
            b"",
        )])
        .await;
        let client = build_client("Basile-test", Duration::from_secs(5)).unwrap();
        let throttle = Throttle::new(Duration::from_millis(1));

        let first = get(&client, &throttle, &format!("{base}/x"), &[]).await;
        assert!(matches!(first, Err(AppError::RateLimited { retry_after_secs: 42 })));

        // The server only accepts one connection: a second request would hang or fail.
        let second = get(&client, &throttle, &format!("{base}/x"), &[]).await;
        assert!(matches!(second, Err(AppError::RateLimited { .. })));
        assert_eq!(server.await.unwrap().len(), 1);
    }

    #[tokio::test]
    async fn retries_once_on_server_error_then_succeeds() {
        let (base, server) = test_server::serve(vec![
            test_server::response("503 Service Unavailable", &[], b""),
            test_server::response("200 OK", &[], b"ok"),
        ])
        .await;
        let client = build_client("Basile-test", Duration::from_secs(5)).unwrap();
        let throttle = Throttle::new(Duration::from_millis(1));
        let response = get(&client, &throttle, &format!("{base}/x"), &[]).await.unwrap();
        assert_eq!(read_bytes(response, 10).await.unwrap(), b"ok");
        let requests = server.await.unwrap();
        assert_eq!(requests.len(), 2);
        assert!(requests[0].to_ascii_lowercase().contains("accept-encoding: gzip"));
    }

    #[tokio::test]
    async fn client_errors_are_not_retried() {
        let (base, server) =
            test_server::serve(vec![test_server::response("404 Not Found", &[], b"")]).await;
        let client = build_client("Basile-test", Duration::from_secs(5)).unwrap();
        let throttle = Throttle::new(Duration::from_millis(1));
        let result = get(&client, &throttle, &format!("{base}/x"), &[]).await;
        assert!(matches!(result, Err(AppError::Provider(_))));
        assert_eq!(server.await.unwrap().len(), 1);
    }

    #[tokio::test]
    async fn oversized_bodies_are_rejected() {
        let (base, _server) =
            test_server::serve(vec![test_server::response("200 OK", &[], b"0123456789")]).await;
        let client = build_client("Basile-test", Duration::from_secs(5)).unwrap();
        let throttle = Throttle::new(Duration::from_millis(1));
        let response = get(&client, &throttle, &format!("{base}/x"), &[]).await.unwrap();
        assert!(matches!(read_bytes(response, 5).await, Err(AppError::Provider(_))));
    }
}

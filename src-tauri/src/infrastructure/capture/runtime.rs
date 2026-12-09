//! Background capture: one thread per network interface reads Albion's UDP datagrams
//! (kernel filter on the game's ports), one thread decodes them. Read-only, local only.

use std::{
    collections::HashMap,
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, AtomicI64, AtomicU64, Ordering},
        mpsc,
    },
    thread::JoinHandle,
    time::{SystemTime, UNIX_EPOCH},
};

use serde::Serialize;

use super::{
    elevated,
    npcap::{CaptureError, Npcap, udp_datagram},
    photon::{Message, PhotonDecoder},
};

/// Ports of the Albion Online servers (login, game, chat).
pub const ALBION_PORTS: [u16; 3] = [5055, 5056, 5058];
const FILTER: &str = "udp and (port 5055 or port 5056 or port 5058)";
/// Albion puts its own event / operation code in these parameters.
const EVENT_CODE_PARAM: u8 = 252;
const OPERATION_CODE_PARAM: u8 = 253;
/// Datagrams waiting for the decoder; beyond that the newest are dropped (never blocks capture).
const QUEUE: usize = 4096;

#[derive(Default)]
struct Stats {
    packets: AtomicU64,
    messages: AtomicU64,
    encrypted: AtomicU64,
    dropped: AtomicU64,
    last_packet_ms: AtomicI64,
    /// How often each Albion event / operation code was seen (for diagnostics and mapping).
    events: Mutex<HashMap<i64, u64>>,
    operations: Mutex<HashMap<i64, u64>>,
}

struct Running {
    stop: Arc<AtomicBool>,
    threads: Vec<JoinHandle<()>>,
    devices: Vec<String>,
    mode: CaptureMode,
}

/// How the traffic is read.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum CaptureMode {
    /// Npcap driver: Basile runs as a normal program.
    Npcap,
    /// No driver: an elevated companion process reads a raw socket.
    Elevated,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CodeCount {
    pub code: i64,
    pub count: u64,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CaptureStatus {
    /// Npcap is installed and could be loaded.
    pub available: bool,
    pub running: bool,
    /// How capture runs, `None` when stopped.
    pub mode: Option<CaptureMode>,
    /// Interfaces being listened to (their descriptions).
    pub devices: Vec<String>,
    pub packets: u64,
    pub messages: u64,
    pub encrypted: u64,
    pub dropped: u64,
    /// Last Albion datagram seen (UTC, RFC 3339), `None` if none yet.
    pub last_packet_at: Option<String>,
    /// Technical details of the last start failure (for diagnostics).
    pub error: Option<String>,
    /// Stable kind of that failure for the UI: `declined` (admin prompt refused) or `failed`.
    pub error_code: Option<&'static str>,
    /// Most frequent Albion event codes seen, most frequent first.
    pub top_events: Vec<CodeCount>,
    pub top_operations: Vec<CodeCount>,
}

/// Lock that survives a panicked thread: the counters are still meaningful.
fn lock<T>(m: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    m.lock().unwrap_or_else(std::sync::PoisonError::into_inner)
}

fn now_ms() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as i64).unwrap_or(0)
}

fn top(map: &HashMap<i64, u64>, n: usize) -> Vec<CodeCount> {
    let mut v: Vec<CodeCount> =
        map.iter().map(|(code, count)| CodeCount { code: *code, count: *count }).collect();
    v.sort_by(|a, b| b.count.cmp(&a.count).then(a.code.cmp(&b.code)));
    v.truncate(n);
    v
}

/// Receives every decoded message. Later increments turn them into player data.
pub type MessageSink = Arc<dyn Fn(&Message) + Send + Sync>;

#[derive(Default)]
pub struct CaptureRuntime {
    running: Mutex<Option<Running>>,
    stats: Arc<Stats>,
    error: Mutex<Option<(&'static str, String)>>,
}

fn error_code(err: &CaptureError) -> &'static str {
    match err {
        CaptureError::Declined => "declined",
        _ => "failed",
    }
}

impl CaptureRuntime {
    pub fn new() -> Self {
        Self::default()
    }

    /// Starts listening on every interface that accepts the filter. Idempotent.
    pub fn start(&self, sink: Option<MessageSink>) -> Result<(), CaptureError> {
        let mut running = lock(&self.running);
        if running.is_some() {
            return Ok(());
        }
        let result = self.spawn(sink);
        match result {
            Ok(r) => {
                match r.mode {
                    CaptureMode::Npcap => {
                        log::info!(
                            "capture started with Npcap on {} interface(s)",
                            r.devices.len()
                        );
                    }
                    CaptureMode::Elevated => {
                        log::info!("capture started through the administrator companion");
                    }
                }
                *lock(&self.error) = None;
                *running = Some(r);
                Ok(())
            }
            Err(err) => {
                log::warn!("capture not started: {err}");
                *lock(&self.error) = Some((error_code(&err), err.to_string()));
                Err(err)
            }
        }
    }

    fn spawn(&self, sink: Option<MessageSink>) -> Result<Running, CaptureError> {
        // BASILE_CAPTURE_WITHOUT_NPCAP=1 tries the elevated companion even where Npcap is
        // installed (to test the mode a PC without Npcap gets).
        let without_npcap = std::env::var_os("BASILE_CAPTURE_WITHOUT_NPCAP").is_some();
        let npcap = match Npcap::load() {
            Ok(_) if without_npcap => None,
            Ok(npcap) => Some(npcap),
            Err(CaptureError::NotInstalled) => None,
            Err(err) => return Err(err),
        };
        let stop = Arc::new(AtomicBool::new(false));
        let (tx, rx) = mpsc::sync_channel::<Vec<u8>>(QUEUE);
        let mut threads = Vec::new();
        let mut devices = Vec::new();
        let mut last_error = None;
        let mode = if npcap.is_some() { CaptureMode::Npcap } else { CaptureMode::Elevated };

        if npcap.is_none() {
            // No driver: a companion process reads the traffic with administrator rights.
            let stats = Arc::clone(&self.stats);
            threads.push(elevated::start(tx.clone(), Arc::clone(&stop), move || {
                stats.packets.fetch_add(1, Ordering::Relaxed);
                stats.last_packet_ms.store(now_ms(), Ordering::Relaxed);
            })?);
        }
        let interfaces = match &npcap {
            Some(npcap) => npcap.devices()?,
            None => Vec::new(),
        };
        for device in interfaces {
            let Some(npcap) = &npcap else { break };
            let mut handle = match npcap.open(&device.name, FILTER) {
                Ok(h) => h,
                Err(err) => {
                    last_error = Some(err);
                    continue;
                }
            };
            devices.push(if device.description.is_empty() {
                device.name.clone()
            } else {
                device.description.clone()
            });
            let (stop, tx, stats) = (Arc::clone(&stop), tx.clone(), Arc::clone(&self.stats));
            threads.push(std::thread::spawn(move || {
                while !stop.load(Ordering::Relaxed) {
                    match handle.next() {
                        Ok(Some(frame)) => {
                            let Some(d) = udp_datagram(handle.datalink, &frame) else { continue };
                            if !ALBION_PORTS.contains(&d.src_port)
                                && !ALBION_PORTS.contains(&d.dst_port)
                            {
                                continue;
                            }
                            stats.packets.fetch_add(1, Ordering::Relaxed);
                            stats.last_packet_ms.store(now_ms(), Ordering::Relaxed);
                            if tx.try_send(d.payload.to_vec()).is_err() {
                                stats.dropped.fetch_add(1, Ordering::Relaxed);
                            }
                        }
                        Ok(None) => {}
                        Err(err) => {
                            log::warn!("capture stopped on one interface: {err}");
                            break;
                        }
                    }
                }
            }));
        }
        drop(tx);
        if threads.is_empty() {
            stop.store(true, Ordering::Relaxed);
            return Err(last_error
                .unwrap_or_else(|| CaptureError::Npcap("no network interface available".into())));
        }

        let stats = Arc::clone(&self.stats);
        threads.push(std::thread::spawn(move || {
            let mut decoder = PhotonDecoder::new();
            let mut seen_encrypted = 0;
            // Ends when every capture thread has stopped (all senders dropped).
            while let Ok(payload) = rx.recv() {
                for message in decoder.decode(&payload) {
                    stats.messages.fetch_add(1, Ordering::Relaxed);
                    let (map, key) = match &message {
                        Message::Event { .. } => (&stats.events, EVENT_CODE_PARAM),
                        _ => (&stats.operations, OPERATION_CODE_PARAM),
                    };
                    if let Some(code) = message.params().get(&key).and_then(|v| v.as_i64()) {
                        *lock(map).entry(code).or_default() += 1;
                    }
                    if let Some(sink) = &sink {
                        sink(&message);
                    }
                }
                let enc = decoder.encrypted_packets;
                stats.encrypted.fetch_add(enc - seen_encrypted, Ordering::Relaxed);
                seen_encrypted = enc;
            }
        }));
        Ok(Running { stop, threads, devices, mode })
    }

    /// Stops every thread and waits for them (each notices within the read timeout).
    pub fn stop(&self) {
        let Some(running) = lock(&self.running).take() else { return };
        running.stop.store(true, Ordering::Relaxed);
        for t in running.threads {
            let _ = t.join();
        }
        log::info!("capture stopped");
    }

    pub fn status(&self) -> CaptureStatus {
        let running = lock(&self.running);
        let last = self.stats.last_packet_ms.load(Ordering::Relaxed);
        // One lock, released before anything else is read (a second lock in the same
        // expression would wait on the first forever).
        let error = lock(&self.error).clone();
        CaptureStatus {
            available: Npcap::load().is_ok(),
            running: running.is_some(),
            devices: running.as_ref().map(|r| r.devices.clone()).unwrap_or_default(),
            mode: running.as_ref().map(|r| r.mode),
            packets: self.stats.packets.load(Ordering::Relaxed),
            messages: self.stats.messages.load(Ordering::Relaxed),
            encrypted: self.stats.encrypted.load(Ordering::Relaxed),
            dropped: self.stats.dropped.load(Ordering::Relaxed),
            last_packet_at: (last > 0)
                .then(|| chrono::DateTime::from_timestamp_millis(last))
                .flatten()
                .map(|t| t.to_rfc3339_opts(chrono::SecondsFormat::Millis, true)),
            error_code: error.as_ref().map(|(c, _)| *c),
            error: error.map(|(_, m)| m),
            top_events: top(&lock(&self.stats.events), 12),
            top_operations: top(&lock(&self.stats.operations), 12),
        }
    }
}

/// Development aid: writes every decoded message as one JSON line, to identify the game's
/// event codes on real traffic. Enabled only by the `BASILE_CAPTURE_LOG` environment variable.
pub fn jsonl_recorder(path: &std::path::Path) -> std::io::Result<MessageSink> {
    use std::io::Write;
    let file = std::fs::OpenOptions::new().create(true).append(true).open(path)?;
    let writer = Mutex::new(std::io::BufWriter::new(file));
    Ok(Arc::new(move |message: &Message| {
        let (kind, code, params) = match message {
            Message::Request { code, params } => ("request", *code, params),
            Message::Response { code, params, .. } => ("response", *code, params),
            Message::Event { code, params } => ("event", *code, params),
        };
        let mut keys: Vec<_> = params.keys().copied().collect();
        keys.sort_unstable();
        let params: serde_json::Map<String, serde_json::Value> =
            keys.into_iter().map(|k| (k.to_string(), to_json(&params[&k]))).collect();
        let line =
            serde_json::json!({ "t": now_ms(), "kind": kind, "code": code, "params": params });
        let mut w = lock(&writer);
        let _ = writeln!(w, "{line}");
        let _ = w.flush();
    }))
}

fn to_json(v: &super::photon::Value) -> serde_json::Value {
    use super::photon::Value as V;
    use serde_json::json;
    match v {
        V::Null => serde_json::Value::Null,
        V::Bool(b) => json!(b),
        V::Byte(b) => json!(b),
        V::Short(s) => json!(s),
        V::Int(i) => json!(i),
        V::Long(l) => json!(l),
        V::Float(f) => json!(f),
        V::Double(d) => json!(d),
        V::Str(s) => json!(s),
        // Short byte arrays are ids (containers, tabs): their value matters to match them.
        V::Bytes(b) if b.len() <= 64 => {
            json!({ "hex": b.iter().map(|x| format!("{x:02x}")).collect::<String>() })
        }
        V::Bytes(b) => json!({ "bytes": b.len() }),
        V::Array(items) => serde_json::Value::Array(items.iter().map(to_json).collect()),
        V::Dictionary(pairs) => serde_json::Value::Array(
            pairs.iter().map(|(k, v)| json!([to_json(k), to_json(v)])).collect(),
        ),
        V::Custom(t, b) => json!({ "custom": t, "bytes": b.len() }),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn top_codes_are_sorted_by_frequency() {
        let map: HashMap<i64, u64> = [(3, 5), (1, 9), (2, 5)].into_iter().collect();
        let t = top(&map, 2);
        assert_eq!(t, vec![CodeCount { code: 1, count: 9 }, CodeCount { code: 2, count: 5 }]);
    }

    #[test]
    fn status_without_capture_is_idle_and_stop_is_harmless() {
        let rt = CaptureRuntime::new();
        rt.stop();
        let s = rt.status();
        assert!(!s.running);
        assert_eq!((s.packets, s.messages), (0, 0));
        assert_eq!(s.last_packet_at, None);
    }
}

/// Standalone recorder for mapping work, independent of the app (which restarts on every code
/// change in development): `BASILE_RECORD_FILE=<file> BASILE_RECORD_MINUTES=<n>
/// cargo test live_record -- --ignored --nocapture`. Read-only, like the app's capture.
#[cfg(test)]
mod record {
    use super::*;

    #[test]
    #[ignore = "captures real traffic for several minutes"]
    fn live_record() {
        let path = std::env::var("BASILE_RECORD_FILE").expect("BASILE_RECORD_FILE");
        let minutes: u64 =
            std::env::var("BASILE_RECORD_MINUTES").ok().and_then(|m| m.parse().ok()).unwrap_or(20);
        let rt = CaptureRuntime::new();
        rt.start(Some(jsonl_recorder(std::path::Path::new(&path)).unwrap())).expect("capture");
        let end = std::time::Instant::now() + std::time::Duration::from_secs(minutes * 60);
        while std::time::Instant::now() < end {
            std::thread::sleep(std::time::Duration::from_secs(30));
            let s = rt.status();
            println!("packets {} messages {} encrypted {}", s.packets, s.messages, s.encrypted);
        }
        rt.stop();
    }
}

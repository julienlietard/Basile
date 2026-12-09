//! Capture without Npcap. Windows only lets an administrator read raw network traffic, so a
//! small companion process (this same executable started with `--capture-helper`) is launched
//! through the Windows elevation prompt. It opens a raw socket in receive-all mode, keeps only
//! UDP datagrams from Albion's servers, and streams them to Basile over 127.0.0.1, after a
//! one-time token. Basile itself never runs elevated. Nothing is ever sent to the network.

use std::{
    io::{Read, Write},
    net::{TcpListener, TcpStream},
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
        mpsc::SyncSender,
    },
    thread::JoinHandle,
    time::{Duration, Instant},
};

use super::{npcap::CaptureError, runtime::ALBION_PORTS};

pub const HELPER_FLAG: &str = "--capture-helper";
/// Time left to the user to answer the Windows prompt.
const ACCEPT_TIMEOUT: Duration = Duration::from_secs(120);
/// Largest datagram forwarded (UDP payloads are far smaller).
const MAX_FRAME: usize = 65_535;

/// Frame on the local link: 4-byte big-endian length, then the UDP payload.
/// An empty frame is a heartbeat (lets the helper notice that Basile has closed).
pub fn write_frame(w: &mut impl Write, payload: &[u8]) -> std::io::Result<()> {
    w.write_all(&(payload.len() as u32).to_be_bytes())?;
    w.write_all(payload)
}

/// Marks a frame carrying the companion's last words (why it stops) instead of a datagram.
const ERROR_FLAG: u32 = 0x8000_0000;

/// Sent by the companion just before it exits on a failure, so Basile can say why.
pub fn write_error(w: &mut impl Write, message: &str) -> std::io::Result<()> {
    let text = &message.as_bytes()[..message.len().min(1024)];
    w.write_all(&(text.len() as u32 | ERROR_FLAG).to_be_bytes())?;
    w.write_all(text)
}

/// Reads one frame. A companion error frame comes back as an `Other` error with its message.
pub fn read_frame(r: &mut impl Read) -> std::io::Result<Vec<u8>> {
    let mut len = [0u8; 4];
    r.read_exact(&mut len)?;
    let raw = u32::from_be_bytes(len);
    if raw & ERROR_FLAG != 0 {
        let mut text = vec![0u8; (raw & !ERROR_FLAG).min(1024) as usize];
        r.read_exact(&mut text)?;
        return Err(std::io::Error::other(String::from_utf8_lossy(&text).into_owned()));
    }
    let len = raw as usize;
    if len > MAX_FRAME {
        return Err(std::io::Error::new(std::io::ErrorKind::InvalidData, "frame too large"));
    }
    let mut buf = vec![0u8; len];
    r.read_exact(&mut buf)?;
    Ok(buf)
}

/// Basile's side: waits for the companion on a local port, checks its token, then forwards
/// every datagram to the decoder. Returns once the companion is connected.
pub fn start(
    tx: SyncSender<Vec<u8>>,
    stop: Arc<AtomicBool>,
    on_datagram: impl Fn() + Send + 'static,
) -> Result<JoinHandle<()>, CaptureError> {
    start_with(tx, stop, on_datagram, launch_elevated)
}

fn start_with(
    tx: SyncSender<Vec<u8>>,
    stop: Arc<AtomicBool>,
    on_datagram: impl Fn() + Send + 'static,
    launch: impl FnOnce(u16, &str) -> Result<(), CaptureError>,
) -> Result<JoinHandle<()>, CaptureError> {
    let listener = TcpListener::bind(("127.0.0.1", 0))
        .map_err(|e| CaptureError::Npcap(format!("local link: {e}")))?;
    let port = listener.local_addr().map_err(|e| CaptureError::Npcap(e.to_string()))?.port();
    let token = uuid::Uuid::new_v4().simple().to_string();
    launch(port, &token)?;

    listener.set_nonblocking(true).map_err(|e| CaptureError::Npcap(e.to_string()))?;
    let deadline = Instant::now() + ACCEPT_TIMEOUT;
    let mut stream = loop {
        match listener.accept() {
            Ok((s, addr)) if addr.ip().is_loopback() => break s,
            Ok(_) => continue,
            Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => {
                if Instant::now() > deadline || stop.load(Ordering::Relaxed) {
                    return Err(CaptureError::Helper("the capture companion did not start".into()));
                }
                std::thread::sleep(Duration::from_millis(100));
            }
            Err(e) => return Err(CaptureError::Helper(e.to_string())),
        }
    };
    let _ = stream.set_nonblocking(false);
    let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
    // Only the process we started knows the token: nothing else can feed fake data.
    let mut received = [0u8; 32];
    if stream.read_exact(&mut received).is_err() || received != token.as_bytes()[..32] {
        return Err(CaptureError::Helper("unexpected local connection".into()));
    }
    Ok(std::thread::spawn(move || {
        while !stop.load(Ordering::Relaxed) {
            match read_frame(&mut stream) {
                Ok(payload) if payload.is_empty() => {}
                Ok(payload) => {
                    on_datagram();
                    let _ = tx.try_send(payload);
                }
                Err(e)
                    if matches!(
                        e.kind(),
                        std::io::ErrorKind::WouldBlock | std::io::ErrorKind::TimedOut
                    ) => {}
                Err(e) => {
                    if !stop.load(Ordering::Relaxed) {
                        log::warn!("capture companion stopped: {e}");
                    }
                    break;
                }
            }
        }
        // Dropping the stream tells the companion to exit.
    }))
}

#[cfg(windows)]
fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

/// Starts this executable as the capture companion through the Windows elevation prompt.
#[cfg(windows)]
fn launch_elevated(port: u16, token: &str) -> Result<(), CaptureError> {
    use windows_sys::Win32::{
        Foundation::GetLastError,
        UI::{
            Shell::{SEE_MASK_NOASYNC, SHELLEXECUTEINFOW, ShellExecuteExW},
            WindowsAndMessaging::SW_HIDE,
        },
    };
    let exe = std::env::current_exe().map_err(|e| CaptureError::Helper(e.to_string()))?;
    let verb = wide("runas");
    let file = wide(&exe.to_string_lossy());
    let params = wide(&format!("{HELPER_FLAG} {port} {token}"));
    // SAFETY: zero-initialised plain C struct, then the documented fields are filled in.
    let mut info: SHELLEXECUTEINFOW = unsafe { std::mem::zeroed() };
    info.cbSize = std::mem::size_of::<SHELLEXECUTEINFOW>() as u32;
    info.fMask = SEE_MASK_NOASYNC;
    info.lpVerb = verb.as_ptr();
    info.lpFile = file.as_ptr();
    info.lpParameters = params.as_ptr();
    info.nShow = SW_HIDE;
    // SAFETY: every pointer refers to a NUL-terminated UTF-16 buffer alive during the call.
    if unsafe { ShellExecuteExW(&mut info) } == 0 {
        // SAFETY: reads the calling thread's last error.
        let code = unsafe { GetLastError() };
        return Err(if code == 1223 {
            CaptureError::Declined
        } else {
            CaptureError::Helper(format!("cannot start the capture companion (error {code})"))
        });
    }
    Ok(())
}

#[cfg(not(windows))]
fn launch_elevated(_port: u16, _token: &str) -> Result<(), CaptureError> {
    Err(CaptureError::Helper("capture without Npcap is only available on Windows".into()))
}

/// Local IPv4 address used to reach the Internet (the one Albion's traffic goes through).
/// A UDP "connect" only selects a route: no packet is sent.
fn internet_ipv4() -> std::io::Result<std::net::Ipv4Addr> {
    let probe = std::net::UdpSocket::bind(("0.0.0.0", 0))?;
    probe.connect(("1.1.1.1", 53))?;
    match probe.local_addr()?.ip() {
        std::net::IpAddr::V4(ip) => Ok(ip),
        std::net::IpAddr::V6(_) => Err(std::io::Error::other("no IPv4 route")),
    }
}

/// Entry point of the companion process (`basile.exe --capture-helper <port> <token>`).
/// Runs elevated, reads only, exits as soon as Basile closes the local link.
#[cfg(windows)]
pub fn run_helper(args: &[String]) -> i32 {
    use std::mem::MaybeUninit;

    use socket2::{Domain, Protocol, Socket, Type};
    use windows_sys::Win32::Networking::WinSock::{RCVALL_ON, SIO_RCVALL, WSAIoctl};

    use super::npcap::udp_datagram;

    let (Some(port), Some(token)) = (args.first().and_then(|p| p.parse::<u16>().ok()), args.get(1))
    else {
        return 2;
    };
    let Ok(mut link) = TcpStream::connect(("127.0.0.1", port)) else { return 3 };
    if link.write_all(token.as_bytes()).is_err() {
        return 3;
    }
    let result = (|| -> std::io::Result<()> {
        let ip = internet_ipv4().map_err(|e| std::io::Error::other(format!("no route: {e}")))?;
        let socket = Socket::new(Domain::IPV4, Type::RAW, Some(Protocol::from(0)))?;
        socket.bind(&std::net::SocketAddr::from((ip, 0)).into())?;
        let on: i32 = RCVALL_ON;
        let mut returned = 0u32;
        // SAFETY: documented SIO_RCVALL call on a bound raw socket with a 4-byte input buffer.
        let rc = unsafe {
            WSAIoctl(
                std::os::windows::io::AsRawSocket::as_raw_socket(&socket) as usize,
                SIO_RCVALL,
                (&on as *const i32).cast(),
                4,
                std::ptr::null_mut(),
                0,
                &mut returned,
                std::ptr::null_mut(),
                None,
            )
        };
        if rc != 0 {
            let e = std::io::Error::last_os_error();
            return Err(std::io::Error::other(format!("receive-all mode refused on {ip}: {e}")));
        }
        socket.set_read_timeout(Some(Duration::from_secs(1)))?;
        let mut buf = vec![MaybeUninit::<u8>::uninit(); MAX_FRAME];
        loop {
            match socket.recv(&mut buf) {
                Ok(n) => {
                    // SAFETY: `recv` initialised the first `n` bytes.
                    let packet =
                        unsafe { std::slice::from_raw_parts(buf.as_ptr().cast::<u8>(), n) };
                    // Raw IPv4 (link type 228), server to client only.
                    if let Some(d) = udp_datagram(228, packet)
                        && ALBION_PORTS.contains(&d.src_port)
                    {
                        write_frame(&mut link, d.payload)?;
                    }
                }
                Err(e)
                    if matches!(
                        e.kind(),
                        std::io::ErrorKind::WouldBlock | std::io::ErrorKind::TimedOut
                    ) =>
                {
                    write_frame(&mut link, &[])?;
                }
                Err(e) => return Err(e),
            }
        }
    })();
    match result {
        Ok(()) => 0,
        Err(e) => {
            // Basile may already be gone (closed link): nothing more to do then.
            let _ = write_error(&mut link, &e.to_string());
            1
        }
    }
}

#[cfg(not(windows))]
pub fn run_helper(_args: &[String]) -> i32 {
    2
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_companion_can_say_why_it_stops() {
        let mut wire = Vec::new();
        write_frame(&mut wire, b"datagram").unwrap();
        write_error(&mut wire, "receive-all mode refused").unwrap();
        let mut r = &wire[..];
        assert_eq!(read_frame(&mut r).unwrap(), b"datagram");
        let e = read_frame(&mut r).unwrap_err();
        assert_eq!(e.to_string(), "receive-all mode refused");
    }

    #[test]
    fn frames_round_trip_and_reject_oversized() {
        let mut buf = Vec::new();
        write_frame(&mut buf, b"abc").unwrap();
        write_frame(&mut buf, b"").unwrap();
        let mut r = std::io::Cursor::new(buf);
        assert_eq!(read_frame(&mut r).unwrap(), b"abc");
        assert!(read_frame(&mut r).unwrap().is_empty());
        let mut bad = std::io::Cursor::new(((MAX_FRAME + 1) as u32).to_be_bytes().to_vec());
        assert!(read_frame(&mut bad).is_err());
    }

    fn fake_companion(
        token_override: Option<&'static str>,
    ) -> impl FnOnce(u16, &str) -> Result<(), CaptureError> {
        move |port, token| {
            let token = token_override.map(str::to_owned).unwrap_or_else(|| token.to_owned());
            std::thread::spawn(move || {
                let mut s = TcpStream::connect(("127.0.0.1", port)).unwrap();
                s.write_all(token.as_bytes()).unwrap();
                write_frame(&mut s, b"one").unwrap();
                write_frame(&mut s, b"").unwrap();
                write_frame(&mut s, b"two").unwrap();
            });
            Ok(())
        }
    }

    #[test]
    fn forwards_datagrams_from_the_companion_after_the_token() {
        let (tx, rx) = std::sync::mpsc::sync_channel(8);
        let stop = Arc::new(AtomicBool::new(false));
        let count = Arc::new(std::sync::atomic::AtomicUsize::new(0));
        let c = Arc::clone(&count);
        let handle = start_with(
            tx,
            Arc::clone(&stop),
            move || {
                c.fetch_add(1, Ordering::SeqCst);
            },
            fake_companion(None),
        )
        .unwrap();
        assert_eq!(rx.recv_timeout(Duration::from_secs(5)).unwrap(), b"one");
        assert_eq!(rx.recv_timeout(Duration::from_secs(5)).unwrap(), b"two", "heartbeat skipped");
        handle.join().unwrap();
        assert_eq!(count.load(Ordering::SeqCst), 2);
    }

    #[test]
    fn rejects_a_connection_without_the_token() {
        let (tx, _rx) = std::sync::mpsc::sync_channel(8);
        let stop = Arc::new(AtomicBool::new(false));
        let result =
            start_with(tx, stop, || {}, fake_companion(Some("00000000000000000000000000000000")));
        assert!(matches!(result, Err(CaptureError::Helper(_))));
    }

    #[test]
    fn a_declined_prompt_is_reported() {
        let (tx, _rx) = std::sync::mpsc::sync_channel(8);
        let result = start_with(
            tx,
            Arc::new(AtomicBool::new(false)),
            || {},
            |_, _| Err(CaptureError::Declined),
        );
        assert!(matches!(result, Err(CaptureError::Declined)));
    }

    #[test]
    fn internet_address_is_found_without_sending_anything() {
        // May fail on a machine without any network: then there is nothing to capture anyway.
        if let Ok(ip) = internet_ipv4() {
            assert!(!ip.is_unspecified());
        }
    }
}

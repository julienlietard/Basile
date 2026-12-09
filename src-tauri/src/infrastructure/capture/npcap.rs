//! Npcap (`wpcap.dll`) loaded at run time, so Basile builds and runs without it and simply
//! reports that capture is unavailable. Capture handles are opened in read-only mode with a
//! kernel filter on Albion's UDP ports: no other traffic reaches Basile. Nothing is ever sent.

use std::{
    ffi::{CStr, CString, c_char, c_int, c_uint, c_void},
    path::PathBuf,
    sync::Arc,
};

#[derive(Debug, thiserror::Error)]
pub enum CaptureError {
    #[error("Npcap is not installed")]
    NotInstalled,
    #[error("Npcap error: {0}")]
    Npcap(String),
    /// The user declined the Windows administrator prompt.
    #[error("administrator rights were declined")]
    Declined,
    #[error("capture companion: {0}")]
    Helper(String),
}

#[repr(C)]
struct PcapIf {
    next: *mut PcapIf,
    name: *mut c_char,
    description: *mut c_char,
    addresses: *mut c_void,
    flags: c_uint,
}

/// `struct timeval` on Windows: `long` is 32 bits.
#[repr(C)]
struct Timeval {
    tv_sec: i32,
    tv_usec: i32,
}

#[repr(C)]
struct PktHdr {
    ts: Timeval,
    caplen: u32,
    len: u32,
}

#[repr(C)]
struct BpfProgram {
    bf_len: c_uint,
    bf_insns: *mut c_void,
}

type FindAllDevs = unsafe extern "C" fn(*mut *mut PcapIf, *mut c_char) -> c_int;
type FreeAllDevs = unsafe extern "C" fn(*mut PcapIf);
type OpenLive =
    unsafe extern "C" fn(*const c_char, c_int, c_int, c_int, *mut c_char) -> *mut c_void;
type Compile =
    unsafe extern "C" fn(*mut c_void, *mut BpfProgram, *const c_char, c_int, c_uint) -> c_int;
type SetFilter = unsafe extern "C" fn(*mut c_void, *mut BpfProgram) -> c_int;
type FreeCode = unsafe extern "C" fn(*mut BpfProgram);
type NextEx = unsafe extern "C" fn(*mut c_void, *mut *mut PktHdr, *mut *const u8) -> c_int;
type Close = unsafe extern "C" fn(*mut c_void);
type Datalink = unsafe extern "C" fn(*mut c_void) -> c_int;
type GetErr = unsafe extern "C" fn(*mut c_void) -> *const c_char;

const ERRBUF: usize = 256;
const PCAP_IF_LOOPBACK: c_uint = 0x1;
const NETMASK_UNKNOWN: c_uint = 0xffff_ffff;
const SNAPLEN: c_int = 65_535;
/// Read timeout so capture threads notice a stop request.
const READ_TIMEOUT_MS: c_int = 500;

/// The loaded library and the functions Basile uses.
pub struct Npcap {
    _lib: libloading::Library,
    find_all: FindAllDevs,
    free_all: FreeAllDevs,
    open_live: OpenLive,
    compile: Compile,
    set_filter: SetFilter,
    free_code: FreeCode,
    next_ex: NextEx,
    close: Close,
    datalink: Datalink,
    get_err: GetErr,
}

fn npcap_dll() -> Option<PathBuf> {
    let windows = std::env::var_os("WINDIR")?;
    let path = PathBuf::from(windows).join("System32").join("Npcap").join("wpcap.dll");
    path.exists().then_some(path)
}

fn text(ptr: *const c_char) -> String {
    if ptr.is_null() {
        return String::new();
    }
    // SAFETY: Npcap returns NUL-terminated strings that live as long as the call result.
    unsafe { CStr::from_ptr(ptr) }.to_string_lossy().into_owned()
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Device {
    pub name: String,
    pub description: String,
}

impl Npcap {
    /// Loads Npcap from its own folder (so its `Packet.dll` is found next to it).
    pub fn load() -> Result<Arc<Self>, CaptureError> {
        let path = npcap_dll().ok_or(CaptureError::NotInstalled)?;
        #[cfg(windows)]
        // SAFETY: loading Npcap's DLL runs its initialisation code, which is what it is for.
        let lib: libloading::Library = unsafe {
            libloading::os::windows::Library::load_with_flags(
                &path,
                libloading::os::windows::LOAD_WITH_ALTERED_SEARCH_PATH,
            )
        }
        .map_err(|e| CaptureError::Npcap(format!("cannot load wpcap.dll: {e}")))?
        .into();
        #[cfg(not(windows))]
        // SAFETY: as above.
        let lib = unsafe { libloading::Library::new(&path) }
            .map_err(|e| CaptureError::Npcap(format!("cannot load wpcap: {e}")))?;

        macro_rules! sym {
            ($name:literal) => {
                // SAFETY: the signatures match the documented pcap C API.
                *unsafe { lib.get(concat!($name, "\0").as_bytes()) }
                    .map_err(|e| CaptureError::Npcap(format!("missing {}: {e}", $name)))?
            };
        }
        Ok(Arc::new(Self {
            find_all: sym!("pcap_findalldevs"),
            free_all: sym!("pcap_freealldevs"),
            open_live: sym!("pcap_open_live"),
            compile: sym!("pcap_compile"),
            set_filter: sym!("pcap_setfilter"),
            free_code: sym!("pcap_freecode"),
            next_ex: sym!("pcap_next_ex"),
            close: sym!("pcap_close"),
            datalink: sym!("pcap_datalink"),
            get_err: sym!("pcap_geterr"),
            _lib: lib,
        }))
    }

    /// Network interfaces that can carry the game's traffic (loopback excluded).
    pub fn devices(&self) -> Result<Vec<Device>, CaptureError> {
        let mut errbuf = [0 as c_char; ERRBUF];
        let mut head: *mut PcapIf = std::ptr::null_mut();
        // SAFETY: valid out-pointer and error buffer of the documented size.
        if unsafe { (self.find_all)(&mut head, errbuf.as_mut_ptr()) } != 0 {
            return Err(CaptureError::Npcap(text(errbuf.as_ptr())));
        }
        let mut out = Vec::new();
        let mut cur = head;
        while !cur.is_null() {
            // SAFETY: `cur` walks the list returned by pcap_findalldevs until NULL.
            let dev = unsafe { &*cur };
            if dev.flags & PCAP_IF_LOOPBACK == 0 && !dev.addresses.is_null() {
                out.push(Device { name: text(dev.name), description: text(dev.description) });
            }
            cur = dev.next;
        }
        // SAFETY: frees the list obtained above, exactly once.
        unsafe { (self.free_all)(head) };
        Ok(out)
    }

    /// Opens one interface, non-promiscuous, with a kernel filter.
    pub fn open(self: &Arc<Self>, device: &str, filter: &str) -> Result<Handle, CaptureError> {
        let name = CString::new(device).map_err(|_| CaptureError::Npcap("bad device".into()))?;
        let filter = CString::new(filter).map_err(|_| CaptureError::Npcap("bad filter".into()))?;
        let mut errbuf = [0 as c_char; ERRBUF];
        // SAFETY: valid C strings and error buffer; promiscuous mode off.
        let p = unsafe {
            (self.open_live)(name.as_ptr(), SNAPLEN, 0, READ_TIMEOUT_MS, errbuf.as_mut_ptr())
        };
        if p.is_null() {
            return Err(CaptureError::Npcap(text(errbuf.as_ptr())));
        }
        let mut handle = Handle { npcap: Arc::clone(self), p, datalink: 0 };
        let mut program = BpfProgram { bf_len: 0, bf_insns: std::ptr::null_mut() };
        // SAFETY: `p` is a live handle; `program` is freed right after use.
        unsafe {
            if (self.compile)(p, &mut program, filter.as_ptr(), 1, NETMASK_UNKNOWN) != 0 {
                return Err(CaptureError::Npcap(text((self.get_err)(p))));
            }
            let set = (self.set_filter)(p, &mut program);
            (self.free_code)(&mut program);
            if set != 0 {
                return Err(CaptureError::Npcap(text((self.get_err)(p))));
            }
        }
        // SAFETY: live handle.
        handle.datalink = unsafe { (self.datalink)(p) };
        Ok(handle)
    }
}

/// One open capture. Used by a single thread; closed on drop.
pub struct Handle {
    npcap: Arc<Npcap>,
    p: *mut c_void,
    pub datalink: i32,
}

// SAFETY: a pcap handle may move between threads as long as one thread uses it at a time,
// which `&mut self` on `next` guarantees.
unsafe impl Send for Handle {}

impl Handle {
    /// Next captured frame; `Ok(None)` on read timeout (nothing arrived).
    pub fn next(&mut self) -> Result<Option<Vec<u8>>, CaptureError> {
        let mut header: *mut PktHdr = std::ptr::null_mut();
        let mut data: *const u8 = std::ptr::null();
        // SAFETY: live handle and valid out-pointers.
        let r = unsafe { (self.npcap.next_ex)(self.p, &mut header, &mut data) };
        match r {
            1 if !header.is_null() && !data.is_null() => {
                // SAFETY: on success Npcap points to a header and `caplen` bytes of data,
                // valid until the next call: copied right away.
                let len = unsafe { (*header).caplen } as usize;
                Ok(Some(unsafe { std::slice::from_raw_parts(data, len) }.to_vec()))
            }
            0 | 1 => Ok(None),
            // SAFETY: live handle.
            _ => Err(CaptureError::Npcap(text(unsafe { (self.npcap.get_err)(self.p) }))),
        }
    }
}

impl Drop for Handle {
    fn drop(&mut self) {
        // SAFETY: closes the handle opened in `open`, exactly once.
        unsafe { (self.npcap.close)(self.p) };
    }
}

/// UDP datagram extracted from a captured frame.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Datagram<'a> {
    pub src_port: u16,
    pub dst_port: u16,
    pub payload: &'a [u8],
}

/// Ethernet (with VLAN), BSD loopback/NULL and raw IP links; IPv4 and IPv6; UDP only.
pub fn udp_datagram(datalink: i32, frame: &[u8]) -> Option<Datagram<'_>> {
    let ip = match datalink {
        1 => {
            let mut ethertype = u16::from_be_bytes([*frame.get(12)?, *frame.get(13)?]);
            let mut offset = 14;
            if ethertype == 0x8100 {
                ethertype = u16::from_be_bytes([*frame.get(16)?, *frame.get(17)?]);
                offset = 18;
            }
            if ethertype != 0x0800 && ethertype != 0x86DD {
                return None;
            }
            frame.get(offset..)?
        }
        0 => frame.get(4..)?,
        12 | 101 | 228 | 229 => frame,
        _ => return None,
    };
    let version = ip.first()? >> 4;
    let udp = match version {
        4 => {
            let ihl = usize::from(ip.first()? & 0x0F) * 4;
            if *ip.get(9)? != 17 || ihl < 20 {
                return None;
            }
            ip.get(ihl..)?
        }
        6 => {
            if *ip.get(6)? != 17 {
                return None;
            }
            ip.get(40..)?
        }
        _ => return None,
    };
    let len = usize::from(u16::from_be_bytes([*udp.get(4)?, *udp.get(5)?]));
    Some(Datagram {
        src_port: u16::from_be_bytes([*udp.first()?, *udp.get(1)?]),
        dst_port: u16::from_be_bytes([*udp.get(2)?, *udp.get(3)?]),
        payload: udp.get(8..len.max(8).min(udp.len()))?,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ipv4_udp(src: u16, dst: u16, payload: &[u8]) -> Vec<u8> {
        let mut f = vec![0u8; 12];
        f.extend([0x08, 0x00]);
        let total = 20 + 8 + payload.len();
        let mut ip = vec![0x45, 0, (total >> 8) as u8, total as u8, 0, 0, 0, 0, 64, 17, 0, 0];
        ip.extend([10, 0, 0, 1, 10, 0, 0, 2]);
        f.extend(ip);
        f.extend(src.to_be_bytes());
        f.extend(dst.to_be_bytes());
        f.extend(((8 + payload.len()) as u16).to_be_bytes());
        f.extend([0, 0]);
        f.extend(payload);
        f
    }

    #[test]
    fn extracts_udp_from_ethernet_ipv4() {
        let frame = ipv4_udp(5056, 50000, b"photon");
        let d = udp_datagram(1, &frame).unwrap();
        assert_eq!((d.src_port, d.dst_port, d.payload), (5056, 50000, &b"photon"[..]));
        // Ethernet padding after the datagram is not part of the payload.
        let mut padded = frame.clone();
        padded.extend([0; 6]);
        assert_eq!(udp_datagram(1, &padded).unwrap().payload, b"photon");
    }

    #[test]
    fn rejects_non_udp_and_garbage() {
        let mut tcp = ipv4_udp(5056, 1, b"x");
        tcp[14 + 9] = 6;
        assert!(udp_datagram(1, &tcp).is_none());
        assert!(udp_datagram(1, &[0; 10]).is_none());
        assert!(udp_datagram(999, &[0; 64]).is_none());
        for len in 0..40 {
            let _ = udp_datagram(1, &ipv4_udp(5056, 1, b"payload")[..len]);
        }
    }

    #[test]
    fn missing_npcap_is_reported_not_fatal() {
        // On machines without Npcap the loader says so; with Npcap it loads.
        match Npcap::load() {
            Ok(n) => {
                let _ = n.devices();
            }
            Err(e) => assert!(matches!(e, CaptureError::NotInstalled | CaptureError::Npcap(_))),
        }
    }
}

/// Manual diagnostic on this PC (needs Npcap): `cargo test live_albion -- --ignored --nocapture`.
/// Listens to the game ports for 20 seconds and tries to decode what it sees; reads only.
#[cfg(test)]
mod live {
    use std::{
        collections::HashMap,
        sync::{
            Arc,
            atomic::{AtomicBool, Ordering},
            mpsc,
        },
        time::{Duration, Instant},
    };

    use super::*;
    use crate::infrastructure::capture::photon::PhotonDecoder;

    #[test]
    #[ignore = "captures real traffic for 20 seconds"]
    fn live_albion() {
        let npcap = Npcap::load().expect("Npcap");
        let (tx, rx) = mpsc::channel::<(bool, Vec<u8>)>();
        let stop = Arc::new(AtomicBool::new(false));
        for d in npcap.devices().unwrap() {
            let Ok(mut h) = npcap.open(&d.name, "udp and (port 5055 or port 5056 or port 5058)")
            else {
                continue;
            };
            let (tx, stop) = (tx.clone(), Arc::clone(&stop));
            std::thread::spawn(move || {
                while !stop.load(Ordering::Relaxed) {
                    if let Ok(Some(frame)) = h.next()
                        && let Some(dg) = udp_datagram(h.datalink, &frame)
                    {
                        let to_server = matches!(dg.dst_port, 5055 | 5056 | 5058);
                        let _ = tx.send((to_server, dg.payload.to_vec()));
                    }
                }
            });
        }
        drop(tx);
        let deadline = Instant::now() + Duration::from_secs(30);
        let mut packets = 0u64;
        // (direction, command type, message type byte) -> count; message type 0x80+ = encrypted.
        let mut kinds: HashMap<(&str, u8, u8), u64> = HashMap::new();
        let mut decoder = PhotonDecoder::new();
        let mut messages = 0u64;
        while Instant::now() < deadline {
            let Ok((to_server, p)) = rx.recv_timeout(Duration::from_millis(200)) else { continue };
            packets += 1;
            messages += decoder.decode(&p).len() as u64;
            let dir = if to_server { "client->server" } else { "server->client" };
            let commands = p.get(3).copied().unwrap_or(0);
            let mut pos = 12;
            for _ in 0..commands {
                let Some(head) = p.get(pos..pos + 12) else { break };
                let kind = head[0];
                let len = i32::from_be_bytes([head[4], head[5], head[6], head[7]]) as usize;
                let skip = if matches!(kind, 7 | 11) { 4 } else { 0 };
                if matches!(kind, 6 | 7 | 11)
                    && let Some(mt) = p.get(pos + 12 + skip + 1)
                {
                    *kinds.entry((dir, kind, *mt)).or_default() += 1;
                } else {
                    *kinds.entry((dir, kind, 0)).or_default() += 1;
                }
                if len < 12 {
                    break;
                }
                pos += len;
            }
        }
        stop.store(true, Ordering::Relaxed);
        println!("packets {packets}, messages {messages}, encrypted {}", decoder.encrypted_packets);
        let mut v: Vec<_> = kinds.into_iter().collect();
        v.sort();
        for ((dir, kind, mt), n) in v {
            println!("{dir} command {kind} message-type {mt:#04x}: {n}");
        }
    }
}

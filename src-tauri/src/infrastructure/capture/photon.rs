//! Read-only decoder for the Photon UDP protocol used by the Albion Online client
//! (transport commands in big-endian, message values in "Protocol18").
//! It turns captured payloads into operation requests/responses and events. It never builds,
//! sends or alters a packet. Every read is bounds-checked: malformed input is skipped.

use std::collections::HashMap;

/// Values carried by Photon's "Protocol18" serialisation.
#[derive(Debug, Clone, PartialEq)]
pub enum Value {
    Null,
    Bool(bool),
    Byte(u8),
    Short(i16),
    Int(i32),
    Long(i64),
    Float(f32),
    Double(f64),
    Str(String),
    Bytes(Vec<u8>),
    Array(Vec<Value>),
    Dictionary(Vec<(Value, Value)>),
    Custom(u8, Vec<u8>),
}

impl Value {
    /// Any integer type as `i64` (Photon sends small numbers in compact forms).
    pub fn as_i64(&self) -> Option<i64> {
        match self {
            Self::Byte(v) => Some(i64::from(*v)),
            Self::Short(v) => Some(i64::from(*v)),
            Self::Int(v) => Some(i64::from(*v)),
            Self::Long(v) => Some(*v),
            _ => None,
        }
    }

    pub fn as_str(&self) -> Option<&str> {
        match self {
            Self::Str(s) => Some(s),
            _ => None,
        }
    }

    /// Any number as `f64` (health and energy are sent as floats).
    pub fn as_f64(&self) -> Option<f64> {
        match self {
            Self::Float(v) => Some(f64::from(*v)),
            Self::Double(v) => Some(*v),
            other => other.as_i64().map(|v| v as f64),
        }
    }

    /// Integer arrays, whatever their element type.
    pub fn as_i64_list(&self) -> Option<Vec<i64>> {
        match self {
            Self::Bytes(v) => Some(v.iter().map(|x| i64::from(*x)).collect()),
            Self::Array(items) => items.iter().map(Value::as_i64).collect(),
            _ => None,
        }
    }
}

pub type Params = HashMap<u8, Value>;

#[derive(Debug, Clone, PartialEq)]
pub enum Message {
    Request { code: u8, params: Params },
    Response { code: u8, return_code: i16, params: Params },
    Event { code: u8, params: Params },
}

impl Message {
    pub fn params(&self) -> &Params {
        match self {
            Self::Request { params, .. }
            | Self::Response { params, .. }
            | Self::Event { params, .. } => params,
        }
    }
}

/// Largest message accepted after reassembly (the game sends far smaller ones).
const MAX_MESSAGE: usize = 4 * 1024 * 1024;
const MAX_DEPTH: u8 = 16;
/// Fragmented messages not completed after this many new ones are dropped.
const MAX_PENDING: usize = 64;

/// Protocol18 type codes (the subset the game uses, plus their compact forms).
mod t {
    pub const UNKNOWN: u8 = 0;
    pub const BOOLEAN: u8 = 2;
    pub const BYTE: u8 = 3;
    pub const SHORT: u8 = 4;
    pub const FLOAT: u8 = 5;
    pub const DOUBLE: u8 = 6;
    pub const STRING: u8 = 7;
    pub const NULL: u8 = 8;
    pub const COMPRESSED_INT: u8 = 9;
    pub const COMPRESSED_LONG: u8 = 10;
    pub const INT1: u8 = 11;
    pub const INT1_NEG: u8 = 12;
    pub const INT2: u8 = 13;
    pub const INT2_NEG: u8 = 14;
    pub const LONG1: u8 = 15;
    pub const LONG1_NEG: u8 = 16;
    pub const LONG2: u8 = 17;
    pub const LONG2_NEG: u8 = 18;
    pub const CUSTOM: u8 = 19;
    pub const DICTIONARY: u8 = 20;
    pub const HASHTABLE: u8 = 21;
    pub const OBJECT_ARRAY: u8 = 23;
    pub const BOOL_FALSE: u8 = 27;
    pub const BOOL_TRUE: u8 = 28;
    pub const SHORT_ZERO: u8 = 29;
    pub const INT_ZERO: u8 = 30;
    pub const LONG_ZERO: u8 = 31;
    pub const FLOAT_ZERO: u8 = 32;
    pub const DOUBLE_ZERO: u8 = 33;
    pub const BYTE_ZERO: u8 = 34;
    pub const ARRAY: u8 = 0x40;
    pub const BOOLEAN_ARRAY: u8 = 0x42;
    pub const BYTE_ARRAY: u8 = 0x43;
    pub const SHORT_ARRAY: u8 = 0x44;
    pub const FLOAT_ARRAY: u8 = 0x45;
    pub const DOUBLE_ARRAY: u8 = 0x46;
    pub const STRING_ARRAY: u8 = 0x47;
    pub const COMPRESSED_INT_ARRAY: u8 = 0x49;
    pub const COMPRESSED_LONG_ARRAY: u8 = 0x4A;
    pub const CUSTOM_ARRAY: u8 = 0x53;
    pub const HASHTABLE_ARRAY: u8 = 0x55;
    pub const CUSTOM_SLIM: u8 = 0x80;
}

struct Reader<'a> {
    data: &'a [u8],
    pos: usize,
}

impl<'a> Reader<'a> {
    fn new(data: &'a [u8]) -> Self {
        Self { data, pos: 0 }
    }
    fn remaining(&self) -> usize {
        self.data.len().saturating_sub(self.pos)
    }
    fn take(&mut self, n: usize) -> Option<&'a [u8]> {
        if n > self.remaining() {
            return None;
        }
        let out = &self.data[self.pos..self.pos + n];
        self.pos += n;
        Some(out)
    }
    fn u8(&mut self) -> Option<u8> {
        self.take(1).map(|b| b[0])
    }
    /// Transport fields are big-endian.
    fn be_i32(&mut self) -> Option<i32> {
        self.take(4).map(|b| i32::from_be_bytes([b[0], b[1], b[2], b[3]]))
    }
    /// Protocol18 fixed-size values are little-endian.
    fn le_u16(&mut self) -> Option<u16> {
        self.take(2).map(|b| u16::from_le_bytes([b[0], b[1]]))
    }
    fn le_i16(&mut self) -> Option<i16> {
        self.take(2).map(|b| i16::from_le_bytes([b[0], b[1]]))
    }
    fn le_f32(&mut self) -> Option<f32> {
        self.take(4).map(|b| f32::from_le_bytes([b[0], b[1], b[2], b[3]]))
    }
    fn le_f64(&mut self) -> Option<f64> {
        self.take(8).map(|b| f64::from_le_bytes(b.try_into().unwrap_or([0; 8])))
    }
    /// Unsigned LEB128-style variable-length integer (7 bits per byte, low first).
    fn varint(&mut self, max_bytes: u32) -> Option<u64> {
        let mut value = 0u64;
        for i in 0..max_bytes {
            let b = self.u8()?;
            value |= u64::from(b & 0x7F) << (7 * i);
            if b & 0x80 == 0 {
                return Some(value);
            }
        }
        None
    }
    fn compressed_i32(&mut self) -> Option<i32> {
        let v = self.varint(5)? as u32;
        Some(((v >> 1) as i32) ^ -((v & 1) as i32))
    }
    fn compressed_i64(&mut self) -> Option<i64> {
        let v = self.varint(10)?;
        Some(((v >> 1) as i64) ^ -((v & 1) as i64))
    }
    /// An element count, refused when it cannot possibly fit in what remains
    /// (each element takes at least `min_size` bytes): no huge allocation from bad input.
    fn count(&mut self, min_size: usize) -> Option<usize> {
        let n = usize::try_from(self.varint(5)?).ok()?;
        (n.saturating_mul(min_size) <= self.remaining()).then_some(n)
    }
    fn string(&mut self) -> Option<String> {
        let len = self.count(1)?;
        Some(String::from_utf8_lossy(self.take(len)?).into_owned())
    }
}

fn many(
    r: &mut Reader,
    min_size: usize,
    mut item: impl FnMut(&mut Reader) -> Option<Value>,
) -> Option<Value> {
    let n = r.count(min_size)?;
    let mut out = Vec::with_capacity(n);
    for _ in 0..n {
        out.push(item(r)?);
    }
    Some(Value::Array(out))
}

fn read_value(r: &mut Reader, type_code: u8, depth: u8) -> Option<Value> {
    if depth > MAX_DEPTH {
        return None;
    }
    let depth = depth + 1;
    if type_code >= t::CUSTOM_SLIM {
        let len = r.count(1)?;
        return Some(Value::Custom(type_code & 0x7F, r.take(len)?.to_vec()));
    }
    Some(match type_code {
        t::UNKNOWN | t::NULL => Value::Null,
        t::BOOLEAN => Value::Bool(r.u8()? != 0),
        t::BOOL_FALSE => Value::Bool(false),
        t::BOOL_TRUE => Value::Bool(true),
        t::BYTE => Value::Byte(r.u8()?),
        t::BYTE_ZERO => Value::Byte(0),
        t::SHORT => Value::Short(r.le_i16()?),
        t::SHORT_ZERO => Value::Short(0),
        t::FLOAT => Value::Float(r.le_f32()?),
        t::FLOAT_ZERO => Value::Float(0.0),
        t::DOUBLE => Value::Double(r.le_f64()?),
        t::DOUBLE_ZERO => Value::Double(0.0),
        t::STRING => Value::Str(r.string()?),
        t::COMPRESSED_INT => Value::Int(r.compressed_i32()?),
        t::INT_ZERO => Value::Int(0),
        t::INT1 => Value::Int(i32::from(r.u8()?)),
        t::INT1_NEG => Value::Int(-i32::from(r.u8()?)),
        t::INT2 => Value::Int(i32::from(r.le_u16()?)),
        t::INT2_NEG => Value::Int(-i32::from(r.le_u16()?)),
        t::COMPRESSED_LONG => Value::Long(r.compressed_i64()?),
        t::LONG_ZERO => Value::Long(0),
        t::LONG1 => Value::Long(i64::from(r.u8()?)),
        t::LONG1_NEG => Value::Long(-i64::from(r.u8()?)),
        t::LONG2 => Value::Long(i64::from(r.le_u16()?)),
        t::LONG2_NEG => Value::Long(-i64::from(r.le_u16()?)),
        t::CUSTOM => {
            let code = r.u8()?;
            let len = r.count(1)?;
            Value::Custom(code, r.take(len)?.to_vec())
        }
        t::BYTE_ARRAY => {
            let len = r.count(1)?;
            Value::Bytes(r.take(len)?.to_vec())
        }
        t::BOOLEAN_ARRAY => {
            let n = usize::try_from(r.varint(5)?).ok()?;
            let bits = r.take(n.div_ceil(8))?;
            Value::Array((0..n).map(|i| Value::Bool(bits[i / 8] & (1 << (i % 8)) != 0)).collect())
        }
        t::SHORT_ARRAY => many(r, 2, |r| r.le_i16().map(Value::Short))?,
        t::FLOAT_ARRAY => many(r, 4, |r| r.le_f32().map(Value::Float))?,
        t::DOUBLE_ARRAY => many(r, 8, |r| r.le_f64().map(Value::Double))?,
        t::STRING_ARRAY => many(r, 1, |r| r.string().map(Value::Str))?,
        t::COMPRESSED_INT_ARRAY => many(r, 1, |r| r.compressed_i32().map(Value::Int))?,
        t::COMPRESSED_LONG_ARRAY => many(r, 1, |r| r.compressed_i64().map(Value::Long))?,
        t::CUSTOM_ARRAY => {
            let n = r.count(1)?;
            let code = r.u8()?;
            let mut out = Vec::with_capacity(n);
            for _ in 0..n {
                let len = r.count(1)?;
                out.push(Value::Custom(code, r.take(len)?.to_vec()));
            }
            Value::Array(out)
        }
        t::OBJECT_ARRAY => many(r, 1, |r| {
            let tc = r.u8()?;
            read_value(r, tc, depth)
        })?,
        t::ARRAY => {
            let n = r.count(0)?;
            let element = r.u8()?;
            let mut out = Vec::with_capacity(n.min(r.remaining()));
            for _ in 0..n {
                out.push(read_value(r, element, depth)?);
            }
            Value::Array(out)
        }
        t::HASHTABLE => read_hashtable(r, depth)?,
        t::HASHTABLE_ARRAY => many(r, 1, |r| read_hashtable(r, depth))?,
        t::DICTIONARY => {
            let key_type = r.u8()?;
            let value_type = r.u8()?;
            let n = r.count(1)?;
            let mut out = Vec::with_capacity(n);
            for _ in 0..n {
                let kt = if key_type == t::UNKNOWN { r.u8()? } else { key_type };
                let k = read_value(r, kt, depth)?;
                let vt = if value_type == t::UNKNOWN { r.u8()? } else { value_type };
                out.push((k, read_value(r, vt, depth)?));
            }
            Value::Dictionary(out)
        }
        // Nested messages and dictionary arrays are not used by the data Basile reads.
        _ => return None,
    })
}

fn read_hashtable(r: &mut Reader, depth: u8) -> Option<Value> {
    let n = r.count(2)?;
    let mut out = Vec::with_capacity(n);
    for _ in 0..n {
        let kt = r.u8()?;
        let k = read_value(r, kt, depth)?;
        let vt = r.u8()?;
        out.push((k, read_value(r, vt, depth)?));
    }
    Some(Value::Dictionary(out))
}

fn read_params(r: &mut Reader) -> Option<Params> {
    let n = usize::from(r.u8()?);
    let mut params = HashMap::with_capacity(n);
    for _ in 0..n {
        let key = r.u8()?;
        let tc = r.u8()?;
        params.insert(key, read_value(r, tc, 0)?);
    }
    Some(params)
}

/// Decodes one message body (after the signal byte and the message type).
fn read_message(message_type: u8, body: &[u8]) -> Option<Message> {
    let mut r = Reader::new(body);
    match message_type {
        2 => Some(Message::Request { code: r.u8()?, params: read_params(&mut r)? }),
        3 | 7 => {
            let code = r.u8()?;
            let return_code = r.le_i16()?;
            let debug_type = r.u8()?;
            read_value(&mut r, debug_type, 0)?;
            Some(Message::Response { code, return_code, params: read_params(&mut r)? })
        }
        4 => Some(Message::Event { code: r.u8()?, params: read_params(&mut r)? }),
        // Other types (internal, or encrypted: high bit set) are skipped.
        _ => None,
    }
}

struct Pending {
    buffer: Vec<u8>,
    received: usize,
    age: usize,
}

/// Stateful decoder: keeps fragmented messages until they are complete.
#[derive(Default)]
pub struct PhotonDecoder {
    pending: HashMap<i32, Pending>,
    /// Payloads seen with the encryption flag (not readable).
    pub encrypted_packets: u64,
}

impl PhotonDecoder {
    pub fn new() -> Self {
        Self::default()
    }

    /// All complete messages contained in one UDP payload.
    pub fn decode(&mut self, payload: &[u8]) -> Vec<Message> {
        let mut out = Vec::new();
        let mut r = Reader::new(payload);
        let Some(header) = r.take(12) else { return out };
        let flags = header[2];
        let commands = header[3];
        if flags == 1 {
            self.encrypted_packets += 1;
            return out;
        }
        if flags == 0xCC {
            // CRC enabled: 4 more bytes before the commands. Not verified (read-only use).
            if r.take(4).is_none() {
                return out;
            }
        }
        for _ in 0..commands {
            if self.command(&mut r, &mut out).is_none() {
                break;
            }
        }
        out
    }

    fn command(&mut self, r: &mut Reader, out: &mut Vec<Message>) -> Option<()> {
        let kind = r.u8()?;
        let _channel = r.u8()?;
        let _flags = r.u8()?;
        let _reserved = r.u8()?;
        let length = usize::try_from(r.be_i32()?).ok()?.checked_sub(12)?;
        let _sequence = r.be_i32()?;
        let body = r.take(length)?;
        match kind {
            6 => self.reliable(body, out),
            // Unreliable and unsequenced commands carry one more 4-byte sequence number.
            7 | 11 => self.reliable(body.get(4..)?, out),
            8 => self.fragment(body, out),
            _ => {}
        }
        Some(())
    }

    fn reliable(&mut self, body: &[u8], out: &mut Vec<Message>) {
        // Signal byte, message type, then the message.
        if body.len() < 2 {
            return;
        }
        let message_type = body[1];
        if message_type & 0x80 != 0 {
            self.encrypted_packets += 1;
            return;
        }
        if let Some(m) = read_message(message_type, &body[2..]) {
            out.push(m);
        }
    }

    fn fragment(&mut self, body: &[u8], out: &mut Vec<Message>) {
        let mut r = Reader::new(body);
        let (Some(start), Some(_count), Some(_number), Some(total), Some(offset)) =
            (r.be_i32(), r.be_i32(), r.be_i32(), r.be_i32(), r.be_i32())
        else {
            return;
        };
        let (Ok(total), Ok(offset)) = (usize::try_from(total), usize::try_from(offset)) else {
            return;
        };
        if total == 0 || total > MAX_MESSAGE {
            return;
        }
        let data = &body[r.pos..];
        let Some(end) = offset.checked_add(data.len()).filter(|e| *e <= total) else { return };

        for p in self.pending.values_mut() {
            p.age += 1;
        }
        self.pending.retain(|_, p| p.age <= MAX_PENDING);
        let entry = self.pending.entry(start).or_insert_with(|| Pending {
            buffer: vec![0; total],
            received: 0,
            age: 0,
        });
        if entry.buffer.len() != total {
            self.pending.remove(&start);
            return;
        }
        entry.buffer[offset..end].copy_from_slice(data);
        entry.received += data.len();
        entry.age = 0;
        if entry.received >= total
            && let Some(done) = self.pending.remove(&start)
        {
            self.reliable(&done.buffer, out);
        }
    }
}

/// Test helpers that build packets the way the game does (never used outside tests).
#[cfg(test)]
pub mod build {
    use super::{Value, t};

    fn varint(out: &mut Vec<u8>, mut v: u64) {
        loop {
            let b = (v & 0x7F) as u8;
            v >>= 7;
            if v == 0 {
                out.push(b);
                return;
            }
            out.push(b | 0x80);
        }
    }

    pub fn value(out: &mut Vec<u8>, v: &Value) {
        match v {
            Value::Null => out.push(t::NULL),
            Value::Bool(b) => out.push(if *b { t::BOOL_TRUE } else { t::BOOL_FALSE }),
            Value::Byte(b) => out.extend([t::BYTE, *b]),
            Value::Short(s) => {
                out.push(t::SHORT);
                out.extend(s.to_le_bytes());
            }
            Value::Int(i) => {
                out.push(t::COMPRESSED_INT);
                varint(out, ((*i << 1) ^ (*i >> 31)) as u32 as u64);
            }
            Value::Long(l) => {
                out.push(t::COMPRESSED_LONG);
                varint(out, ((*l << 1) ^ (*l >> 63)) as u64);
            }
            Value::Float(f) => {
                out.push(t::FLOAT);
                out.extend(f.to_le_bytes());
            }
            Value::Str(s) => {
                out.push(t::STRING);
                varint(out, s.len() as u64);
                out.extend(s.as_bytes());
            }
            Value::Bytes(b) => {
                out.push(t::BYTE_ARRAY);
                varint(out, b.len() as u64);
                out.extend(b);
            }
            Value::Array(items) => {
                // Arrays of compressed ints only (enough for the tests).
                out.push(t::COMPRESSED_INT_ARRAY);
                varint(out, items.len() as u64);
                for i in items {
                    if let Value::Int(i) = i {
                        varint(out, ((*i << 1) ^ (*i >> 31)) as u32 as u64);
                    }
                }
            }
            other => panic!("not needed in tests: {other:?}"),
        }
    }

    pub fn params(out: &mut Vec<u8>, params: &[(u8, Value)]) {
        out.push(params.len() as u8);
        for (k, v) in params {
            out.push(*k);
            value(out, v);
        }
    }

    /// One reliable command holding an event.
    pub fn event_command(code: u8, params_list: &[(u8, Value)]) -> Vec<u8> {
        let mut body = vec![0xF3, 4, code];
        params(&mut body, params_list);
        command(6, &body)
    }

    pub fn command(kind: u8, body: &[u8]) -> Vec<u8> {
        let mut out = vec![kind, 0, 1, 0];
        out.extend(((body.len() + 12) as i32).to_be_bytes());
        out.extend(1i32.to_be_bytes());
        out.extend(body);
        out
    }

    pub fn packet(commands: &[Vec<u8>]) -> Vec<u8> {
        let mut out = vec![0, 1, 0, commands.len() as u8];
        out.extend(0u32.to_be_bytes());
        out.extend(0i32.to_be_bytes());
        for c in commands {
            out.extend(c);
        }
        out
    }
}

#[cfg(test)]
mod tests {
    use super::{build::*, *};

    fn hex(s: &str) -> Vec<u8> {
        s.split_whitespace().map(|b| u8::from_str_radix(b, 16).unwrap()).collect()
    }

    #[test]
    fn decodes_a_real_albion_packet() {
        // Captured on 2026-12-09: header, one unreliable command, a movement event
        // (code 3: object id as compressed long, position bytes). No personal data.
        let mut p = hex("00 00 00 01 b9 a1 1e 68 22 87 d4 ce \
             07 00 00 00 00 00 00 3a 00 00 23 ce 00 00 8f 0e \
             f3 04 03 02 00 0a dc c8 24 01 43 1e");
        p.extend([0u8; 30]);
        let msgs = PhotonDecoder::new().decode(&p);
        assert_eq!(msgs.len(), 1);
        let Message::Event { code, params } = &msgs[0] else { panic!("{msgs:?}") };
        assert_eq!(*code, 3);
        assert_eq!(params[&0].as_i64(), Some(299_566));
        assert!(matches!(&params[&1], Value::Bytes(b) if b.len() == 30));
    }

    #[test]
    fn decodes_events_requests_and_responses() {
        let event = event_command(
            1,
            &[
                (0, Value::Long(-123)),
                (1, Value::Str("Basilus".into())),
                (2, Value::Array(vec![Value::Int(1), Value::Int(-2)])),
                (252, Value::Short(77)),
            ],
        );
        let mut req_body = vec![0xF3, 2, 1];
        params(&mut req_body, &[(253, Value::Short(9))]);
        let mut resp_body = vec![0xF3, 3, 1, 0, 0, t::NULL];
        params(&mut resp_body, &[(253, Value::Short(9)), (0, Value::Bool(true))]);

        let mut d = PhotonDecoder::new();
        let msgs = d.decode(&packet(&[event, command(6, &req_body), command(6, &resp_body)]));
        assert_eq!(msgs.len(), 3);
        let Message::Event { code, params } = &msgs[0] else { panic!() };
        assert_eq!(*code, 1);
        assert_eq!(params[&252].as_i64(), Some(77));
        assert_eq!(params[&0].as_i64(), Some(-123));
        assert_eq!(params[&1].as_str(), Some("Basilus"));
        assert_eq!(params[&2].as_i64_list(), Some(vec![1, -2]));
        assert!(matches!(msgs[1], Message::Request { code: 1, .. }));
        assert!(matches!(msgs[2], Message::Response { code: 1, return_code: 0, .. }));
    }

    #[test]
    fn compact_integer_forms() {
        let mut body = vec![0xF3, 4, 1, 4];
        body.extend([1, t::INT1, 200]);
        body.extend([2, t::INT2_NEG, 0x10, 0x27]);
        body.extend([3, t::LONG_ZERO]);
        body.extend([4, t::LONG2, 0xE8, 0x03]);
        let msgs = PhotonDecoder::new().decode(&packet(&[command(6, &body)]));
        let p = msgs[0].params();
        assert_eq!(p[&1].as_i64(), Some(200));
        assert_eq!(p[&2].as_i64(), Some(-10_000));
        assert_eq!(p[&3].as_i64(), Some(0));
        assert_eq!(p[&4].as_i64(), Some(1000));
    }

    #[test]
    fn unreliable_and_unsequenced_commands_carry_an_extra_sequence() {
        let mut body = 7i32.to_be_bytes().to_vec();
        body.extend([0xF3, 4, 1]);
        params(&mut body, &[(252, Value::Short(5))]);
        let mut d = PhotonDecoder::new();
        assert_eq!(d.decode(&packet(&[command(7, &body)])).len(), 1);
        assert_eq!(d.decode(&packet(&[command(11, &body)])).len(), 1);
    }

    #[test]
    fn reassembles_fragments_in_any_order() {
        let mut message = vec![0xF3, 4, 1];
        params(&mut message, &[(0, Value::Str("x".repeat(300))), (252, Value::Short(3))]);
        let total = message.len() as i32;
        let frag = |offset: usize, end: usize| {
            let mut b = Vec::new();
            for v in [99i32, 2, 0, total, offset as i32] {
                b.extend(v.to_be_bytes());
            }
            b.extend(&message[offset..end]);
            command(8, &b)
        };
        let half = message.len() / 2;
        let mut d = PhotonDecoder::new();
        assert!(d.decode(&packet(&[frag(half, message.len())])).is_empty());
        let msgs = d.decode(&packet(&[frag(0, half)]));
        assert_eq!(msgs.len(), 1);
        assert_eq!(msgs[0].params()[&252].as_i64(), Some(3));
    }

    #[test]
    fn encrypted_payloads_are_counted_not_decoded() {
        let mut d = PhotonDecoder::new();
        let mut p = packet(&[event_command(1, &[])]);
        p[2] = 1;
        assert!(d.decode(&p).is_empty());
        let body = [0xF3u8, 0x84, 1, 0];
        assert!(d.decode(&packet(&[command(6, &body)])).is_empty());
        assert_eq!(d.encrypted_packets, 2);
    }

    #[test]
    fn malformed_input_never_panics() {
        let mut d = PhotonDecoder::new();
        let valid = packet(&[event_command(
            1,
            &[(0, Value::Long(1)), (1, Value::Str("abc".into())), (252, Value::Short(1))],
        )]);
        // Every truncation and a cheap pseudo-random corruption of every byte.
        for len in 0..valid.len() {
            d.decode(&valid[..len]);
        }
        let mut seed = 0x2545F491u32;
        for i in 0..valid.len() {
            for _ in 0..64 {
                seed ^= seed << 13;
                seed ^= seed >> 17;
                seed ^= seed << 5;
                let mut copy = valid.clone();
                copy[i] = seed as u8;
                d.decode(&copy);
            }
        }
        // Absurd counts do not allocate.
        let body = [0xF3u8, 4, 1, 1, 0, t::BYTE_ARRAY, 0xFF, 0xFF, 0xFF, 0xFF, 0x0F];
        assert!(d.decode(&packet(&[command(6, &body)])).is_empty());
    }
}

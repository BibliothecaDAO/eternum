use crate::felt::Felt;
use crate::schema::{Member, Registry, Scope, TypeDefinition};

pub type Fields = Vec<(String, String)>;

pub enum Decoded {
    Set {
        model: usize,
        entity: String,
        key: Fields,
        value: Fields,
    },
    Member {
        model: usize,
        entity: String,
        key: Fields,
        member: String,
        value: String,
    },
    Delete {
        model: usize,
        entity: String,
        key: Fields,
    },
    Event {
        name: String,
        game: Option<u32>,
        entity: String,
        fields: Fields,
        key_fields: usize,
        place: EventPlace,
    },
    Unreadable {
        game: u32,
        reason: String,
    },
}

pub struct EventPlace {
    pub block: Option<u64>,
    pub transaction_hash: Felt,
    pub transaction_index: usize,
    pub event_index: u64,
}

pub struct Position<'a> {
    pub block: Option<u64>,
    pub transaction_hash: &'a str,
    pub transaction_index: usize,
    pub event_index: u64,
}

impl Decoded {
    pub fn model(&self) -> Option<usize> {
        match self {
            Decoded::Set { model, .. }
            | Decoded::Member { model, .. }
            | Decoded::Delete { model, .. } => Some(*model),
            Decoded::Event { .. } | Decoded::Unreadable { .. } => None,
        }
    }

    pub fn game(&self, registry: &Registry) -> Option<u32> {
        match self {
            Decoded::Set { model, key, .. } | Decoded::Member { model, key, .. } | Decoded::Delete { model, key, .. } => {
                named_game(registry.models[*model].scope, key)
            }
            Decoded::Event { game, .. } => *game,
            Decoded::Unreadable { game, .. } => Some(*game),
        }
    }
}

fn named_game(scope: Scope, key: &Fields) -> Option<u32> {
    let named = (scope == Scope::Game).then(|| scalar_field(key, "game_id"))??;
    u32::try_from(named.low_u64()?).ok().filter(|game| *game != 0)
}

pub fn row_key(felts: &[Felt]) -> Result<String, String> {
    if felts.is_empty() {
        return Err("Row key needs at least one felt".into());
    }
    let mut key = String::with_capacity(felts.len() * 12);
    for (index, felt) in felts.iter().enumerate() {
        if index > 0 {
            key.push(':');
        }
        felt.write_hex(&mut key);
    }
    Ok(key)
}

pub fn write_fields(out: &mut String, fields: &[(String, String)]) {
    for (index, (name, value)) in fields.iter().enumerate() {
        if index > 0 {
            out.push(',');
        }
        write_json_string(out, name);
        out.push(':');
        out.push_str(value);
    }
}

pub fn write_json_string(out: &mut String, text: &str) {
    out.push('"');
    for character in text.chars() {
        match character {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            '\u{8}' => out.push_str("\\b"),
            '\u{c}' => out.push_str("\\f"),
            c if (c as u32) < 0x20 => out.push_str(&format!("\\u{:04x}", c as u32)),
            c => out.push(c),
        }
    }
    out.push('"');
}

pub fn field<'a>(fields: &'a Fields, name: &str) -> Option<&'a str> {
    fields
        .iter()
        .find(|(field, _)| field == name)
        .map(|(_, value)| value.as_str())
}

pub fn scalar_field(fields: &Fields, name: &str) -> Option<Felt> {
    field(fields, name).and_then(|value| Felt::parse(value.trim_matches('"')))
}

pub struct Decoder<'a> {
    pub registry: &'a Registry,
}

impl<'a> Decoder<'a> {
    pub fn decode_members(&self, members: &[Member], felts: &[Felt]) -> Result<Fields, String> {
        let mut reader = Reader {
            registry: self.registry,
            felts,
            offset: 0,
        };
        let mut fields = Vec::with_capacity(members.len());
        for member in members {
            let mut value = String::new();
            reader.read(&member.ty, &mut value)?;
            fields.push((member.name.clone(), value));
        }
        if reader.offset != felts.len() {
            return Err("Native row has trailing values".into());
        }
        Ok(fields)
    }

    pub fn decode(&self, keys: &[Felt], data: &[Felt], from: Felt, position: &Position) -> Result<Decoded, String> {
        if from != self.registry.world {
            return Err(format!("Foreign native emitter {}", from.hex()));
        }
        let (index, layout) = self
            .registry
            .layouts
            .iter()
            .enumerate()
            .find(|(_, layout)| {
                layout
                    .prefix
                    .iter()
                    .enumerate()
                    .all(|(i, prefix)| keys.get(i) == Some(prefix))
            })
            .ok_or("Unknown native event prefix")?;
        let header = &keys[layout.prefix.len()..];
        if layout.projection.is_some() {
            self.decode_event(index, header, data, position)
        } else {
            self.decode_row(&layout.name, header, data)
        }
    }

    pub fn game_named_by(&self, keys: &[Felt], data: &[Felt]) -> Option<u32> {
        let layout = self.registry.layouts.iter().find(|layout| keys.starts_with(&layout.prefix))?;
        let header = &keys[layout.prefix.len()..];
        if let Some((scope, _)) = layout.projection {
            let members: Vec<Member> = layout.members.iter().filter(|member| member.kind.as_deref() == Some("key") && member.name != "version").cloned().collect();
            let named = header.get(header.len().checked_sub(members.len())?..)?;
            return named_game(scope, &self.decode_members(&members, named).ok()?);
        }
        let model = &self.registry.models[*self.registry.by_identity.get(header.get(1)?)?];
        let length = usize::try_from(data.first()?.low_u64()?).ok()?;
        let key = data.get(1..length.checked_add(1)?)?;
        named_game(model.scope, &self.decode_members(&model.keys, key).ok()?)
    }

    fn decode_row(&self, layout: &str, header: &[Felt], data: &[Felt]) -> Result<Decoded, String> {
        if header.first() != Some(&Felt::from_u64(1)) {
            return Err("Unsupported native event version".into());
        }
        let model_index = header
            .get(1)
            .and_then(|identity| self.registry.by_identity.get(identity))
            .copied()
            .ok_or("Unknown native model")?;
        let model = &self.registry.models[model_index];
        if model.derived {
            return Err(format!(
                "Native model {} is derived-only from preset; row events are forbidden",
                model.name
            ));
        }
        let member_event = layout == "RowMemberSet";
        if header.len() != if member_event { 3 } else { 2 } {
            return Err("Malformed native event header".into());
        }
        let (frame_keys, frame_values) = read_frame(data, layout != "RowDeleted")?;
        let key = self.decode_members(&model.keys, &frame_keys)?;
        if model.scope == Scope::Game
            && scalar_field(&key, "game_id").is_some_and(|id| id.is_zero())
        {
            return Err("Reserved native game id".into());
        }
        if let Some(emitter_key) = &model.emitter_key {
            if scalar_field(&key, emitter_key) != Some(self.registry.world) {
                return Err("Native row names a foreign emitter".into());
            }
        }
        let entity = row_key(&frame_keys)?;
        if layout == "RowDeleted" {
            return Ok(Decoded::Delete {
                model: model_index,
                entity,
                key,
            });
        }
        if member_event {
            let member_index = model
                .member_ids
                .iter()
                .position(|id| Some(id) == header.get(2))
                .ok_or("Unknown native member")?;
            let member = &model.members[member_index];
            let mut fields = self.decode_members(std::slice::from_ref(member), &frame_values)?;
            let (name, value) = fields.pop().expect("one member");
            return Ok(Decoded::Member {
                model: model_index,
                entity,
                key,
                member: name,
                value,
            });
        }
        let value = self.decode_members(&model.members, &frame_values)?;
        if model.name == "GameRelease" {
            let release =
                scalar_field(&value, "release_id").ok_or("GameRelease names no release")?;
            let schema = self
                .registry
                .releases
                .get(&release.decimal())
                .cloned()
                .flatten();
            if !schema.as_ref().is_some_and(|schema| self.registry.schemas.contains(schema)) {
                return Err(format!(
                    "Native release {} requires unavailable schema {}",
                    release.decimal(),
                    schema.unwrap_or_else(|| "unknown".into())
                ));
            }
        }
        Ok(Decoded::Set {
            model: model_index,
            entity,
            key,
            value,
        })
    }

    fn decode_event(
        &self,
        layout_index: usize,
        header: &[Felt],
        data: &[Felt],
        position: &Position,
    ) -> Result<Decoded, String> {
        let layout = &self.registry.layouts[layout_index];
        let (scope, version) = layout.projection.expect("event layout");
        let key_members: Vec<Member> = layout
            .members
            .iter()
            .filter(|m| m.kind.as_deref() == Some("key"))
            .cloned()
            .collect();
        let versioned = key_members
            .first()
            .is_some_and(|member| member.name == "version");
        if versioned && header.first() != Some(&Felt::from_u64(version)) {
            return Err("Unsupported native event version".into());
        }
        let (members, felts) = if versioned {
            (&key_members[1..], &header[1.min(header.len())..])
        } else {
            (&key_members[..], header)
        };
        let key = self.decode_members(members, felts)?;
        if scope == Scope::Game && scalar_field(&key, "game_id").is_some_and(|id| id.is_zero()) {
            return Err("Reserved native game id".into());
        }
        let data_members: Vec<Member> = layout
            .members
            .iter()
            .filter(|m| m.kind.as_deref() == Some("data"))
            .cloned()
            .collect();
        let value = self.decode_members(&data_members, data)?;
        let game = match scalar_field(&value, "game_id") {
            Some(game) => Some(game),
            None if scope == Scope::Deployment => None,
            None => Some(scalar_field(&key, "game_id").ok_or_else(|| format!("{} has no scalar game_id", layout.name))?),
        }
        .map(|game| game.low_u64().and_then(|id| u32::try_from(id).ok()).ok_or("Native event game id exceeds u32"))
        .transpose()?;
        let hash = Felt::parse(position.transaction_hash).ok_or("Event transaction hash is not a felt")?;
        let event_position = serde_json::json!({
            "block_number": position.block,
            "transaction_hash": hash.hex(),
            "transaction_index": position.transaction_index,
            "event_index": position.event_index,
        });
        let key_fields = key.len();
        let mut fields = key;
        fields.extend(value);
        fields.push(("event_position".into(), event_position.to_string()));
        Ok(Decoded::Event {
            name: layout.name.clone(),
            game,
            entity: row_key(&[hash, Felt::from_u64(position.event_index)])?,
            fields,
            key_fields,
            place: EventPlace {
                block: position.block,
                transaction_hash: hash,
                transaction_index: position.transaction_index,
                event_index: position.event_index,
            },
        })
    }
}

fn read_frame(data: &[Felt], with_value: bool) -> Result<(Vec<Felt>, Vec<Felt>), String> {
    let mut offset = 0usize;
    let mut span = || -> Result<Vec<Felt>, String> {
        let length = data
            .get(offset)
            .and_then(|felt| felt.low_u64())
            .filter(|length| (*length as usize) < data.len() - offset)
            .ok_or("Malformed native row span")? as usize;
        offset += 1;
        let values = data[offset..offset + length].to_vec();
        offset += length;
        Ok(values)
    };
    let keys = span()?;
    let values = if with_value { span()? } else { Vec::new() };
    if offset != data.len() {
        return Err("Native row has trailing data".into());
    }
    Ok((keys, values))
}

struct Reader<'a> {
    registry: &'a Registry,
    felts: &'a [Felt],
    offset: usize,
}

const BYTES31_BOUND_BITS: u32 = 248;

impl<'a> Reader<'a> {
    fn scalar(&mut self) -> Result<Felt, String> {
        let felt = *self.felts.get(self.offset).ok_or("Truncated native row")?;
        self.offset += 1;
        if !felt.is_felt() {
            return Err("Native value is not a felt".into());
        }
        Ok(felt)
    }

    fn remaining(&self) -> usize {
        self.felts.len() - self.offset
    }

    fn read(&mut self, ty: &str, out: &mut String) -> Result<(), String> {
        if ty == "()" {
            out.push_str("{}");
            return Ok(());
        }
        if let Some(inner) = span_element(ty) {
            let count = self.scalar()?;
            if count.bits() > 63 || count.low_u64().unwrap_or(u64::MAX) > self.remaining() as u64 {
                return Err("Native span exceeds frame".into());
            }
            out.push('[');
            for index in 0..count.low_u64().unwrap_or(0) {
                if index > 0 {
                    out.push(',');
                }
                self.read(inner, out)?;
            }
            out.push(']');
            return Ok(());
        }
        if ty == "core::byte_array::ByteArray" {
            return self.read_byte_array(out);
        }
        if ty.starts_with('(') {
            out.push('{');
            for (index, member) in tuple_types(ty).iter().enumerate() {
                if index > 0 {
                    out.push(',');
                }
                out.push_str(&format!("\"{index}\":"));
                self.read(member, out)?;
            }
            out.push('}');
            return Ok(());
        }
        if ty == "core::integer::u256" {
            let low = self.scalar()?;
            let high = self.scalar()?;
            if low.bits() > 128 || high.bits() > 128 {
                return Err("Native integer exceeds core::integer::u128".into());
            }
            out.push('"');
            Felt::u256(low, high).write_hex(out);
            out.push('"');
            return Ok(());
        }
        match self.registry.schema.types.get(ty) {
            Some(TypeDefinition::Struct { members }) => {
                out.push('{');
                for (index, member) in members.iter().enumerate() {
                    if index > 0 {
                        out.push(',');
                    }
                    write_json_string(out, &member.name);
                    out.push(':');
                    self.read(&member.ty, out)?;
                }
                out.push('}');
                Ok(())
            }
            Some(TypeDefinition::Enum { variants }) => {
                let tag = self.scalar()?;
                let variant = variants
                    .iter()
                    .enumerate()
                    .find(|(ordinal, variant)| {
                        Felt::from_u64(variant.wire_id.unwrap_or(*ordinal as u64)) == tag
                    })
                    .map(|(_, variant)| variant)
                    .ok_or_else(|| format!("Invalid native enum {ty}"))?;
                let mut payload = String::new();
                self.read(&variant.ty, &mut payload)?;
                if ty == "core::bool" {
                    out.push_str(if variant.name == "True" {
                        "true"
                    } else {
                        "false"
                    });
                } else if ty.starts_with("core::option::Option::<") {
                    out.push_str(if variant.name == "Some" {
                        &payload
                    } else {
                        "null"
                    });
                } else if payload == "{}" || payload == "[]" {
                    write_json_string(out, &variant.name);
                } else {
                    out.push('{');
                    write_json_string(out, &variant.name);
                    out.push(':');
                    out.push_str(&payload);
                    out.push('}');
                }
                Ok(())
            }
            None => {
                let value = self.scalar()?;
                if let Some(bits) = integer_bits(ty) {
                    if value.bits() > bits {
                        return Err(format!("Native integer exceeds {ty}"));
                    }
                } else if ty.ends_with("::ContractAddress") {
                    if !value.is_address() {
                        return Err("Native address exceeds range".into());
                    }
                } else if ty != "core::felt252" && !ty.ends_with("::ClassHash") {
                    return Err(format!("Unsupported native type {ty}"));
                }
                out.push('"');
                value.write_hex(out);
                out.push('"');
                Ok(())
            }
        }
    }

    fn read_byte_array(&mut self, out: &mut String) -> Result<(), String> {
        let count = self.scalar()?;
        if count.bits() > 63
            || (count.low_u64().unwrap_or(u64::MAX) as i128) > self.remaining() as i128 - 2
        {
            return Err("Native ByteArray exceeds frame".into());
        }
        let mut bytes = Vec::new();
        for _ in 0..count.low_u64().unwrap_or(0) {
            let word = self.scalar()?;
            if word.bits() > BYTES31_BOUND_BITS {
                return Err("Invalid native ByteArray word".into());
            }
            bytes.extend_from_slice(&word.to_bytes_be()[1..]);
        }
        let pending = self.scalar()?;
        let length = self.scalar()?;
        let length = length
            .low_u64()
            .filter(|length| *length < 31)
            .ok_or("Invalid native ByteArray tail")?;
        if pending.bits() > (8 * length) as u32 {
            return Err("Invalid native ByteArray tail".into());
        }
        bytes.extend_from_slice(&pending.to_bytes_be()[32 - length as usize..]);
        write_json_string(out, &String::from_utf8_lossy(&bytes));
        Ok(())
    }
}

fn integer_bits(ty: &str) -> Option<u32> {
    match ty {
        "core::integer::u8" => Some(8),
        "core::integer::u16" => Some(16),
        "core::integer::u32" => Some(32),
        "core::integer::u64" => Some(64),
        "core::integer::u128" => Some(128),
        _ => None,
    }
}

pub fn span_element(ty: &str) -> Option<&str> {
    let rest = ty
        .strip_prefix("core::array::Span::<")
        .or_else(|| ty.strip_prefix("core::array::Array::<"))?;
    rest.strip_suffix('>')
}

pub fn tuple_types(ty: &str) -> Vec<&str> {
    let inner = &ty[1..ty.len() - 1];
    let mut members = Vec::new();
    let mut depth = 0i32;
    let mut start = 0usize;
    for (index, character) in inner.char_indices() {
        match character {
            '(' | '<' => depth += 1,
            ')' | '>' => depth -= 1,
            ',' if depth == 0 => {
                members.push(inner[start..index].trim());
                start = index + 1;
            }
            _ => {}
        }
    }
    members.push(inner[start..].trim());
    members
}

use std::fmt::Write;

#[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Debug, Default)]
pub struct Felt([u64; 4]);

const PRIME: Felt = Felt([0x0800_0000_0000_0011, 0, 0, 1]);
const ADDRESS_BOUND: Felt = Felt([0x07ff_ffff_ffff_ffff, u64::MAX, u64::MAX, u64::MAX - 255]);

impl Felt {
    pub const ZERO: Felt = Felt([0; 4]);

    pub fn from_u64(value: u64) -> Felt {
        Felt([0, 0, 0, value])
    }

    pub fn parse(text: &str) -> Option<Felt> {
        let text = text.trim();
        if let Some(hex) = text.strip_prefix("0x").or_else(|| text.strip_prefix("0X")) {
            Self::parse_radix(hex, 16)
        } else {
            Self::parse_radix(text, 10)
        }
    }

    fn parse_radix(digits: &str, radix: u64) -> Option<Felt> {
        if digits.is_empty() {
            return None;
        }
        let mut value = Felt::ZERO;
        for character in digits.chars() {
            let digit = character.to_digit(radix as u32)? as u64;
            value = value.mul_add(radix, digit)?;
        }
        Some(value)
    }

    fn mul_add(self, factor: u64, addend: u64) -> Option<Felt> {
        let mut limbs = self.0;
        let mut carry = addend as u128;
        for limb in limbs.iter_mut().rev() {
            let product = (*limb as u128) * (factor as u128) + carry;
            *limb = product as u64;
            carry = product >> 64;
        }
        if carry != 0 { None } else { Some(Felt(limbs)) }
    }

    pub fn is_felt(&self) -> bool {
        *self < PRIME
    }

    pub fn is_address(&self) -> bool {
        *self < ADDRESS_BOUND
    }

    pub fn bits(&self) -> u32 {
        for (index, limb) in self.0.iter().enumerate() {
            if *limb != 0 {
                return (4 - index as u32) * 64 - limb.leading_zeros();
            }
        }
        0
    }

    pub fn is_zero(&self) -> bool {
        self.0 == [0; 4]
    }

    pub fn low_u64(&self) -> Option<u64> {
        if self.0[0] == 0 && self.0[1] == 0 && self.0[2] == 0 {
            Some(self.0[3])
        } else {
            None
        }
    }

    pub fn u256(low: Felt, high: Felt) -> Felt {
        Felt([high.0[2], high.0[3], low.0[2], low.0[3]])
    }

    pub fn to_bytes_be(self) -> [u8; 32] {
        let mut bytes = [0u8; 32];
        for (index, limb) in self.0.iter().enumerate() {
            bytes[index * 8..index * 8 + 8].copy_from_slice(&limb.to_be_bytes());
        }
        bytes
    }

    pub fn write_hex(&self, out: &mut String) {
        out.push_str("0x");
        let mut started = false;
        for limb in self.0 {
            if started {
                let _ = write!(out, "{limb:016x}");
            } else if limb != 0 {
                let _ = write!(out, "{limb:x}");
                started = true;
            }
        }
        if !started {
            out.push('0');
        }
    }

    pub fn hex(&self) -> String {
        let mut out = String::with_capacity(66);
        self.write_hex(&mut out);
        out
    }

    pub fn decimal(&self) -> String {
        let mut limbs = self.0;
        let mut digits = Vec::new();
        loop {
            let mut remainder: u128 = 0;
            for limb in limbs.iter_mut() {
                let current = (remainder << 64) | *limb as u128;
                *limb = (current / 10) as u64;
                remainder = current % 10;
            }
            digits.push(b'0' + remainder as u8);
            if limbs == [0; 4] {
                break;
            }
        }
        digits.reverse();
        String::from_utf8(digits).expect("digits are ascii")
    }
}

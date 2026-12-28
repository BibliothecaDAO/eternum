use eternum_cubit::f128::types::fixed::{Fixed, FixedTrait, ONE_u128};
use crate::fixed_constants as fc;
use crate::ground_noise::ground_noise;
use crate::rules::BiomeClimateConfig;
#[derive(Copy, Drop, Serde, Debug, PartialEq, Default)]
pub enum Biome {
    #[default]
    None,
    DeepOcean,
    Ocean,
    Beach,
    Scorched,
    Bare,
    Tundra,
    Snow,
    TemperateDesert,
    Shrubland,
    Taiga,
    Grassland,
    TemperateDeciduousForest,
    TemperateRainForest,
    SubtropicalDesert,
    TropicalSeasonalForest,
    TropicalRainForest,
    Underground,
}

impl BiomeIntoFelt252 of Into<Biome, felt252> {
    fn into(self: Biome) -> felt252 {
        match self {
            Biome::None => 'None',
            Biome::DeepOcean => 'Deep Ocean',
            Biome::Ocean => 'Ocean',
            Biome::Beach => 'Beach',
            Biome::Scorched => 'Scorched',
            Biome::Bare => 'Bare',
            Biome::Tundra => 'Tundra',
            Biome::Snow => 'Snow',
            Biome::TemperateDesert => 'Temperate Desert',
            Biome::Shrubland => 'Shrubland',
            Biome::Taiga => 'Taiga',
            Biome::Grassland => 'Grassland',
            Biome::TemperateDeciduousForest => 'Temperate Deciduous Forest',
            Biome::TemperateRainForest => 'Temperate Rain Forest',
            Biome::SubtropicalDesert => 'Subtropical Desert',
            Biome::TropicalSeasonalForest => 'Tropical Seasonal Forest',
            Biome::TropicalRainForest => 'Tropical Rain Forest',
            Biome::Underground => 'Underground',
        }
    }
}


impl BiomeIntoU8 of Into<Biome, u8> {
    fn into(self: Biome) -> u8 {
        match self {
            Biome::None => 0,
            Biome::DeepOcean => 1,
            Biome::Ocean => 2,
            Biome::Beach => 3,
            Biome::Scorched => 4,
            Biome::Bare => 5,
            Biome::Tundra => 6,
            Biome::Snow => 7,
            Biome::TemperateDesert => 8,
            Biome::Shrubland => 9,
            Biome::Taiga => 10,
            Biome::Grassland => 11,
            Biome::TemperateDeciduousForest => 12,
            Biome::TemperateRainForest => 13,
            Biome::SubtropicalDesert => 14,
            Biome::TropicalSeasonalForest => 15,
            Biome::TropicalRainForest => 16,
            Biome::Underground => 17,
        }
    }
}


impl U8IntoBiome of Into<u8, Biome> {
    fn into(self: u8) -> Biome {
        match self {
            0 => Biome::None,
            1 => Biome::DeepOcean,
            2 => Biome::Ocean,
            3 => Biome::Beach,
            4 => Biome::Scorched,
            5 => Biome::Bare,
            6 => Biome::Tundra,
            7 => Biome::Snow,
            8 => Biome::TemperateDesert,
            9 => Biome::Shrubland,
            10 => Biome::Taiga,
            11 => Biome::Grassland,
            12 => Biome::TemperateDeciduousForest,
            13 => Biome::TemperateRainForest,
            14 => Biome::SubtropicalDesert,
            15 => Biome::TropicalSeasonalForest,
            16 => Biome::TropicalRainForest,
            17 => Biome::Underground,
            _ => panic!("invalid biome"),
        }
    }
}


mod LEVEL {
    use eternum_cubit::f128::types::fixed::Fixed;
    use crate::fixed_constants as fc;

    pub fn DEEP_OCEAN() -> Fixed {
        fc::_0_17()
    }

    pub fn OCEAN() -> Fixed {
        fc::_0_26()
    }

    pub fn SAND() -> Fixed {
        fc::_0_31()
    }

    pub fn FOREST() -> Fixed {
        fc::_0_42()
    }

    pub fn DESERT() -> Fixed {
        fc::_0_5()
    }

    pub fn MOUNTAIN() -> Fixed {
        fc::_0_56()
    }
}


const MAP_AMPLITUDE: u128 = 24;
const MOISTURE_OCTAVE: u128 = 5;
const SECOND_OCTAVE: u128 = 3689348814741910323;
const THIRD_OCTAVE: u128 = 1537228672809129301;
const SECOND_OCTAVE_MULTIPLIER: u128 = 3843071682022823253;
const SECOND_OCTAVE_REMAINDER: u128 = 47961534591644834200;
const THIRD_OCTAVE_MULTIPLIER: u128 = 9223372036854775810;
const THIRD_OCTAVE_REMAINDER: u128 = 16;
const OCTAVES_SUM: u128 = ONE_u128 + SECOND_OCTAVE + THIRD_OCTAVE;

fn CLIMATE_BPS_DENOMINATOR() -> u16 {
    10000
}

fn neutral_biome_climate() -> BiomeClimateConfig {
    BiomeClimateConfig {
        elevation_scale_bps: CLIMATE_BPS_DENOMINATOR(),
        moisture_scale_bps: CLIMATE_BPS_DENOMINATOR(),
        elevation_bias_bps: CLIMATE_BPS_DENOMINATOR(),
        moisture_bias_bps: CLIMATE_BPS_DENOMINATOR(),
        elevation_seed: 0,
        moisture_seed: 0,
    }
}

fn resolve_climate_bps(value: u16) -> u16 {
    if value == 0 {
        CLIMATE_BPS_DENOMINATOR()
    } else {
        value
    }
}

fn climate_bps_to_fixed(value: u16) -> Fixed {
    FixedTrait::new_unscaled(resolve_climate_bps(value).into(), false)
        / FixedTrait::new_unscaled(CLIMATE_BPS_DENOMINATOR().into(), false)
}

fn climate_bias_to_fixed(value: u16) -> Fixed {
    let bps = resolve_climate_bps(value);
    let denominator = CLIMATE_BPS_DENOMINATOR();
    let diff = if bps >= denominator {
        FixedTrait::new_unscaled((bps - denominator).into(), false)
    } else {
        FixedTrait::new_unscaled((denominator - bps).into(), true)
    };
    diff / FixedTrait::new_unscaled(denominator.into(), false)
}

fn apply_climate_adjustment(value: Fixed, scale_bps: u16, bias_bps: u16) -> Fixed {
    clamp_climate_value(value * climate_bps_to_fixed(scale_bps) + climate_bias_to_fixed(bias_bps))
}

fn clamp_climate_value(value: Fixed) -> Fixed {
    if value < fc::_0() {
        fc::_0()
    } else if value > fc::_1() {
        fc::_1()
    } else {
        value
    }
}

pub fn get_biome(alt: bool, col: u128, row: u128) -> Biome {
    get_biome_with_climate(alt, col, row, neutral_biome_climate())
}


pub fn get_biome_with_climate(alt: bool, col: u128, row: u128, climate: BiomeClimateConfig) -> Biome {
    if alt {
        return Biome::Underground;
    }
    let elevation = apply_climate_adjustment(
        elevation(col + climate.elevation_seed.into(), row + climate.elevation_seed.into()),
        climate.elevation_scale_bps,
        climate.elevation_bias_bps,
    );
    let moisture = apply_climate_adjustment(
        moisture(col + climate.moisture_seed.into(), row + climate.moisture_seed.into()),
        climate.moisture_scale_bps,
        climate.moisture_bias_bps,
    );
    _environment(elevation, moisture)
}


pub fn elevation(col: u128, row: u128) -> Fixed {
    let octaves = whole_percent(ground_noise(first_octave_place(col), first_octave_place(row))) * ONE_u128.into()
        + whole_percent(ground_noise(second_octave_place(col), second_octave_place(row))) * SECOND_OCTAVE.into()
        + whole_percent(ground_noise(third_octave_place(col), third_octave_place(row))) * THIRD_OCTAVE.into();
    signed_fixed(octaves) / FixedTrait::new(OCTAVES_SUM, false) / fc::_100()
}

pub fn moisture(col: u128, row: u128) -> Fixed {
    signed_fixed(whole_percent(ground_noise(moisture_place(col), moisture_place(row))) * ONE_u128.into()) / fc::_100()
}

fn first_octave_place(coord: u128) -> u128 {
    coord * ONE_u128 / MAP_AMPLITUDE
}

fn second_octave_place(coord: u128) -> u128 {
    coord * SECOND_OCTAVE_MULTIPLIER + coord * SECOND_OCTAVE_REMAINDER / (MAP_AMPLITUDE * SECOND_OCTAVE)
}

fn third_octave_place(coord: u128) -> u128 {
    coord * THIRD_OCTAVE_MULTIPLIER + coord * THIRD_OCTAVE_REMAINDER / (MAP_AMPLITUDE * THIRD_OCTAVE)
}

fn moisture_place(coord: u128) -> u128 {
    coord * MOISTURE_OCTAVE * ONE_u128 / MAP_AMPLITUDE
}

fn whole_percent(noise: felt252) -> felt252 {
    let above_zero: u128 = (50 * noise + (100 * ONE_u128).into()).try_into().unwrap();
    (above_zero / ONE_u128).into() - 50
}

fn signed_fixed(value: felt252) -> Fixed {
    match value.try_into() {
        Some(magnitude) => FixedTrait::new(magnitude, false),
        None => FixedTrait::new((-value).try_into().unwrap(), true),
    }
}


fn _environment(elevation: Fixed, moisture: Fixed) -> Biome {
    let biome = if elevation < LEVEL::DEEP_OCEAN() {
        Biome::DeepOcean
    } else if elevation < LEVEL::OCEAN() {
        Biome::Ocean
    } else if elevation < LEVEL::SAND() {
        Biome::Beach
    } else if elevation > LEVEL::MOUNTAIN() {
        if moisture < fc::_0_35() {
            Biome::Scorched
        } else if moisture < fc::_0_45() {
            Biome::Bare
        } else if moisture < fc::_0_6() {
            Biome::Tundra
        } else {
            Biome::Snow
        }
    } else if elevation > LEVEL::DESERT() {
        if moisture < fc::_0_4() {
            Biome::TemperateDesert
        } else if moisture < fc::_0_6() {
            Biome::Shrubland
        } else {
            Biome::Taiga
        }
    } else if elevation > LEVEL::FOREST() {
        if moisture < fc::_0_3() {
            Biome::TemperateDesert
        } else if moisture < fc::_0_45() {
            Biome::Grassland
        } else if moisture < fc::_0_6() {
            Biome::TemperateDeciduousForest
        } else {
            Biome::TemperateRainForest
        }
    } else {
        if moisture < fc::_0_4() {
            Biome::SubtropicalDesert
        } else if moisture < fc::_0_45() {
            Biome::Grassland
        } else if moisture < fc::_0_62() {
            Biome::TropicalSeasonalForest
        } else {
            Biome::TropicalRainForest
        }
    };

    return biome;
}

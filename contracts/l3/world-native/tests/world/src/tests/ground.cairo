use eternum_cubit::f128::procgen::simplex3;
use eternum_cubit::f128::types::fixed::{Fixed, FixedTrait};
use eternum_cubit::f128::types::vec3::Vec3Trait;
use crate::biome::{elevation, moisture};
use crate::fixed_constants as fc;
use crate::ground_noise::{GRADIENTS, ground_noise};

const DRAWS: u128 = 289;
const NOISE_PLACES: u128 = 400;
const GROUND_PLACES: u128 = 105;
const COORDINATE_END: u128 = 0x200000000;

fn distant_place(index: u128) -> (u128, u128) {
    (index * 2147480009 % COORDINATE_END, index * 3221220013 % COORDINATE_END)
}

fn home_place(index: u128) -> (u128, u128) {
    let (site, tile) = (index / 7, index % 7);
    (100000 + site * 200000 + tile % 3, 100000 + site % 4 * 200000 + tile)
}

fn three_way_noise(x: Fixed, z: Fixed) -> Fixed {
    simplex3::noise(Vec3Trait::new(x, fc::_0(), z))
}

fn percent_floor(noise: Fixed) -> Fixed {
    ((noise + fc::_1()) * fc::_100() / FixedTrait::new_unscaled(2, false)).floor()
}

fn octaves() -> Array<Fixed> {
    array![fc::_1(), FixedTrait::new(3689348814741910323, false), FixedTrait::new(1537228672809129301, false)]
}

fn map_amplitude() -> Fixed {
    FixedTrait::new_unscaled(24, false)
}

fn moisture_octave() -> Fixed {
    FixedTrait::new_unscaled(5, false)
}

fn three_way_elevation(col: Fixed, row: Fixed) -> Fixed {
    let mut elevation = fc::_0();
    let mut octaves_sum = fc::_0();
    for octave in octaves() {
        let noise = three_way_noise(col / octave / map_amplitude(), row / octave / map_amplitude());
        elevation += octave * percent_floor(noise);
        octaves_sum += octave;
    }
    elevation / octaves_sum / fc::_100()
}

fn three_way_moisture(col: Fixed, row: Fixed) -> Fixed {
    let noise = three_way_noise(moisture_octave() * col / map_amplitude(), moisture_octave() * row / map_amplitude());
    percent_floor(noise) / fc::_100()
}

fn bits(value: Fixed) -> felt252 {
    value.into()
}

fn assert_same_ground(col: u128, row: u128) {
    let (fixed_col, fixed_row) = (FixedTrait::new_unscaled(col, false), FixedTrait::new_unscaled(row, false));
    assert_eq!(bits(elevation(col, row)), bits(three_way_elevation(fixed_col, fixed_row)));
    assert_eq!(bits(moisture(col, row)), bits(three_way_moisture(fixed_col, fixed_row)));
}

fn away_from_zero(edge: Fixed, turn: Fixed) -> Fixed {
    edge + (edge.floor() * FixedTrait::new_unscaled(2, false) + fc::_1()) * turn
}

fn three_way_gradient(draw: u128) -> [Fixed; 3] {
    let two_sevenths = FixedTrait::new(5270498306774157605, false);
    let start = FixedTrait::new(17129119497016012214, true);
    let seventh = FixedTrait::new(2635249153387078803, false);
    let point = FixedTrait::new_unscaled(draw, false) % FixedTrait::new_unscaled(49, false);
    let column = (point * seventh).floor();
    let line = (point - column * FixedTrait::new_unscaled(7, false)).floor();
    let (x, y) = (column * two_sevenths + start, line * two_sevenths + start);
    let height = fc::_1() - x.abs() - y.abs();
    let turn = if fc::_0() < height {
        fc::_0()
    } else {
        -fc::_1()
    };
    let (x, y) = (away_from_zero(x, turn), away_from_zero(y, turn));
    let length = x * x + y * y + height * height;
    let scale = FixedTrait::new(33072114398950993631, false) - FixedTrait::new(15748625904262413056, false) * length;
    [x * scale, y * scale, height * scale]
}

#[test]
fn the_slopes_are_those_of_the_three_way_noise_to_the_last_digit() {
    for draw in 0..DRAWS {
        let [x, y, z] = three_way_gradient(draw);
        let [in_x, in_y, in_z] = *GRADIENTS.span()[(draw % 49).try_into().unwrap()];
        for ((size, below), expected) in array![(in_x, x), (in_y, y), (in_z, z)] {
            assert_eq!(bits(FixedTrait::new(size.into(), below)), bits(expected));
        }
    }
}

#[test]
fn the_flat_noise_is_the_three_way_noise_bit_for_bit() {
    for index in 0..NOISE_PLACES {
        let (col, row) = distant_place(index);
        let (x, z) = (FixedTrait::new_unscaled(col, false), FixedTrait::new_unscaled(row, false));
        for octave in octaves() {
            let (x, z) = (x / octave / map_amplitude(), z / octave / map_amplitude());
            assert_eq!(ground_noise(x.mag, z.mag), bits(three_way_noise(x, z)));
        }
    }
}

#[test]
fn far_places_keep_the_ground_of_the_three_way_noise() {
    for index in 0..GROUND_PLACES {
        let (col, row) = distant_place(index);
        assert_same_ground(col, row);
    }
}

#[test]
fn home_rings_keep_the_ground_of_the_three_way_noise() {
    for index in 0..GROUND_PLACES {
        let (col, row) = home_place(index);
        assert_same_ground(col, row);
    }
}

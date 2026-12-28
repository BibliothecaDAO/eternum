use core::num::traits::WideMul;
use core::traits::DivRem;
use eternum_cubit::f128::types::fixed::ONE_u128;

const ONE: felt252 = 0x10000000000000000;
const ONE_DIVISOR: NonZero<u128> = 0x10000000000000000;
const HALF: u64 = 0x8000000000000000;
const SIXTH: felt252 = 3074457345618258602;
const THIRD: u64 = 6148914691236517205;

pub const GRADIENTS: [[(u64, bool); 3]; 49] = [
    [(1524356793065627714, false), (1524356793065627714, false), (18292281516787532562, true)],
    [(1845757321724044307, false), (9228786608620221534, false), (14766058573792354449, true)],
    [(1799842960487127651, false), (16198586644384148854, false), (7199371841948510597, true)],
    [(18025978221613410685, true), (1386613709354877742, true), (3, false)],
    [(1639142696157919355, false), (18030569657737112891, true), (3278285392315838710, true)],
    [(1868714502342502635, false), (13081001516397518437, true), (11212287014055015810, true)],
    [(1730971418631752667, false), (5192914255895257993, true), (17309714186317526663, true)],
    [(9228786608620221534, false), (1845757321724044307, false), (14766058573792354449, true)],
    [(9917502027173971376, false), (9917502027173971376, false), (7934001621739177095, true)],
    [(15785357393251898947, true), (8769642996251054969, true), (3, false)],
    [(16198586644384148850, true), (1799842960487127647, true), (7199371841948510605, false)],
    [(16405201269950273804, true), (5468400423316757939, false), (3645600282211171955, false)],
    [(9573144317897096455, false), (13402402045055935031, true), (3829257727158838584, true)],
    [(9802716124081679735, false), (5881629674449007835, true), (11763259348898015683, true)],
    [(16198586644384148854, false), (1799842960487127651, false), (7199371841948510597, true)],
    [(8769642996251054969, true), (15785357393251898947, true), (3, false)],
    [(9917502027173971372, true), (9917502027173971372, true), (7934001621739177104, false)],
    [(9228786608620221529, true), (1845757321724044303, true), (14766058573792354455, false)],
    [(9802716124081679732, true), (5881629674449007844, false), (11763259348898015680, false)],
    [(9573144317897096450, true), (13402402045055935038, false), (3829257727158838579, false)],
    [(16405201269950273806, false), (5468400423316757930, true), (3645600282211171958, true)],
    [(1386613709354877742, true), (18025978221613410685, true), (3, false)],
    [(1799842960487127647, true), (16198586644384148850, true), (7199371841948510605, false)],
    [(1845757321724044303, true), (9228786608620221529, true), (14766058573792354455, false)],
    [(1524356793065627710, true), (1524356793065627710, true), (18292281516787532561, false)],
    [(1730971418631752663, true), (5192914255895258001, false), (17309714186317526660, false)],
    [(1868714502342502631, true), (13081001516397518444, false), (11212287014055015804, false)],
    [(1639142696157919350, true), (18030569657737112892, false), (3278285392315838705, false)],
    [(18030569657737112891, true), (1639142696157919355, false), (3278285392315838710, true)],
    [(5468400423316757939, false), (16405201269950273804, true), (3645600282211171955, false)],
    [(5881629674449007844, false), (9802716124081679732, true), (11763259348898015680, false)],
    [(5192914255895258001, false), (1730971418631752663, true), (17309714186317526660, false)],
    [(5675015048882882892, false), (5675015048882882892, false), (15133373463687687695, false)],
    [(5812758132593632859, false), (13563102309385143335, false), (7750344176791510466, false)],
    [(17778040670934071283, true), (4848556546618383074, true), (7, true)],
    [(13081001516397518437, true), (1868714502342502635, false), (11212287014055015810, true)],
    [(13402402045055935031, true), (9573144317897096455, false), (3829257727158838584, true)],
    [(13402402045055935038, false), (9573144317897096450, true), (3829257727158838579, false)],
    [(13081001516397518444, false), (1868714502342502631, true), (11212287014055015804, false)],
    [(13563102309385143335, false), (5812758132593632859, false), (7750344176791510466, false)],
    [(12598900723409893550, true), (12598900723409893550, true), (8, true)],
    [(13563102309385143327, true), (5812758132593632851, true), (7750344176791510484, true)],
    [(5192914255895257993, true), (1730971418631752667, false), (17309714186317526663, true)],
    [(5881629674449007835, true), (9802716124081679735, false), (11763259348898015683, true)],
    [(5468400423316757930, true), (16405201269950273806, false), (3645600282211171958, true)],
    [(18030569657737112892, false), (1639142696157919350, true), (3278285392315838705, false)],
    [(4848556546618383074, true), (17778040670934071283, true), (7, true)],
    [(5812758132593632851, true), (13563102309385143327, true), (7750344176791510484, true)],
    [(5675015048882882881, true), (5675015048882882881, true), (15133373463687687708, true)],
];

pub fn ground_noise(x: u128, z: u128) -> felt252 {
    let skew = third_of(x) + third_of(z);
    let ((cx, _), (cy, _), (cz, _)) = (split(x + skew), split(skew), split(z + skew));
    let unskew: felt252 = (cx + cy + cz).into() * SIXTH;
    let a = x.into() - cx.into() * ONE + unskew;
    let b = unskew - cy.into() * ONE;
    let c = z.into() - cz.into() * ONE + unskew;
    let ((ix, iy, iz), (jx, jy, jz)) = middle_corners(a, b, c);
    let (i, j, k): (felt252, felt252, felt252) = ((cx % 289).into(), (cy % 289).into(), (cz % 289).into());
    let two_sixths: felt252 = THIRD.into();
    let half: felt252 = HALF.into();
    105
        * (corner(a, b, c, i, j, k)
            + corner(a - ix * ONE + SIXTH, b - iy * ONE + SIXTH, c - iz * ONE + SIXTH, i + ix, j + iy, k + iz)
            + corner(
                a - jx * ONE + two_sixths, b - jy * ONE + two_sixths, c - jz * ONE + two_sixths, i + jx, j + jy, k + jz,
            )
            + corner(a - half, b - half, c - half, i + 1, j + 1, k + 1))
}

type Corner = (felt252, felt252, felt252);

fn middle_corners(a: felt252, b: felt252, c: felt252) -> (Corner, Corner) {
    let (a, b, c) = (raised(a), raised(b), raised(c));
    if a >= b {
        if a > c {
            if b >= c {
                ((1, 0, 0), (1, 1, 0))
            } else {
                ((1, 0, 0), (1, 0, 1))
            }
        } else if b >= c {
            ((0, 0, 0), (1, 1, 1))
        } else {
            ((0, 0, 1), (1, 0, 1))
        }
    } else if b >= c {
        if a > c {
            ((0, 1, 0), (1, 1, 0))
        } else {
            ((0, 1, 0), (0, 1, 1))
        }
    } else {
        ((0, 0, 1), (0, 1, 1))
    }
}

fn corner(x: felt252, y: felt252, z: felt252, i: felt252, j: felt252, k: felt252) -> felt252 {
    let ((x, x_below), (y, y_below), (z, z_below)) = (magnitude(x), magnitude(y), magnitude(z));
    let distance: u128 = share(x, x).into() + share(y, y).into() + share(z, z).into();
    if distance >= HALF.into() {
        return 0;
    }
    let nearness = HALF - distance.try_into().unwrap();
    let squared = share(nearness, nearness);
    let drawn = permute(permute(permute(k).into() + j).into() + i) % 49;
    let [(gx, gx_below), (gy, gy_below), (gz, gz_below)] = *GRADIENTS.span()[drawn];
    let along = signed(share(gx, x), gx_below != x_below)
        + signed(share(gy, y), gy_below != y_below)
        + signed(share(gz, z), gz_below != z_below);
    let (along, along_below) = magnitude(along);
    signed(share(share(squared, squared), along), along_below)
}

fn permute(x: felt252) -> u32 {
    let mixed: u32 = ((34 * x + 1) * x).try_into().unwrap();
    mixed % 289
}

#[inline(always)]
fn third_of(value: u128) -> u128 {
    let (whole, part) = split(value);
    whole * THIRD.into() + share(part, THIRD).into()
}

#[inline(always)]
fn split(value: u128) -> (u128, u64) {
    let (whole, part) = DivRem::div_rem(value, ONE_DIVISOR);
    (whole, part.try_into().unwrap())
}

#[inline(always)]
fn share(a: u64, b: u64) -> u64 {
    (a.wide_mul(b) / ONE_u128).try_into().unwrap()
}

#[inline(always)]
fn raised(value: felt252) -> u128 {
    (value + ONE).try_into().unwrap()
}

#[inline(always)]
fn magnitude(value: felt252) -> (u64, bool) {
    match value.try_into() {
        Some(size) => (size, false),
        None => ((-value).try_into().unwrap(), true),
    }
}

#[inline(always)]
fn signed(size: u64, below: bool) -> felt252 {
    let size: felt252 = size.into();
    if below {
        -size
    } else {
        size
    }
}

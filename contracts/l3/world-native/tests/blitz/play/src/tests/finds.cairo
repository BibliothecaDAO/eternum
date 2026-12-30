use crate::balance::map::{CAMPS_IN_10K_TILES, RIFTS_IN_10K_TILES};
use crate::discovery::Discovery;
use crate::logic::blitz::discovery::draw;

const TILES: u32 = 4000;

fn finds_in(tiles: u32) -> (u128, u128) {
    let mut rifts = 0;
    let mut camps = 0;
    for tile in 0..tiles {
        let found = draw(tile.into());
        if found == Discovery::Mine {
            rifts += 1;
        } else if found == Discovery::Camp {
            camps += 1;
        } else {
            assert!(found == Discovery::None, "not a Blitz find");
        }
    }
    (rifts, camps)
}

#[test]
fn an_explored_tile_shows_a_rift_or_a_camp_on_its_own_roll() {
    let (rifts, camps) = finds_in(TILES);
    let expected_rifts = RIFTS_IN_10K_TILES * TILES.into() / 10000;
    let expected_camps = CAMPS_IN_10K_TILES * TILES.into() / 10000;
    assert!(rifts > expected_rifts / 2 && rifts < expected_rifts * 2, "rifts follow their chance");
    assert!(camps > expected_camps / 2 && camps < expected_camps * 2, "camps follow their chance");
}

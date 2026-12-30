use snforge_std::fs::{FileTrait, read_json};
use crate::troops::Coord;
use super::play_fixture::fixture_params;

#[derive(Drop, Serde)]
struct LayerVectors {
    land: Land,
    places: Places,
    season: Season,
}

#[derive(Drop, Serde)]
struct Land {
    spacing: u32,
    tiles: Array<u32>,
}

#[derive(Drop, Serde)]
struct Places {
    aspect: Array<u8>,
    day: Array<u64>,
    region: Array<u32>,
    regions: Array<u32>,
    timestamp: Array<u64>,
}

#[derive(Drop, Serde)]
struct Season {
    day_unit_seconds: u32,
    end_at: u64,
    scheduled_end_at: u64,
    seed: ByteArray,
    start_main_at: u64,
}

fn layer_vectors() -> LayerVectors {
    let values = read_json(@FileTrait::new("../../../../../packages/core/src/data/realm-layer-vectors.json"));
    let mut encoded = values.span();
    let vectors = Serde::deserialize(ref encoded).expect('layer vectors changed shape');
    assert!(encoded.is_empty(), "layer vectors hold more than this test reads");
    vectors
}

#[test]
fn layers_stand_where_the_shared_vectors_say() {
    let LayerVectors { land, places, .. } = layer_vectors();
    assert_eq!(places.region.len(), 16);
    assert_eq!(places.regions.len(), 16 * 4 * 2);
    for spacing in array![land.spacing / 2, land.spacing] {
        let centre = |cell: u32| cell * spacing + spacing / 2;
        let mut cells = places.regions.span();
        for index in 0..places.region.len() {
            let (region, aspect, day) = (*places.region[index], *places.aspect[index], *places.day[index]);
            for layer in 0_u8..4 {
                let expected = Coord {
                    alt: false, x: centre(*cells.pop_front().unwrap()), y: centre(*cells.pop_front().unwrap()),
                };
                let place = if layer == 2 {
                    crate::expeditions::hollow(spacing, aspect, day)
                } else {
                    crate::expeditions::site(spacing, region, day, layer)
                };
                assert_eq!(place, expected);
            }
        }
    }
}

#[test]
fn land_is_what_the_shared_vectors_say() {
    let LayerVectors { land, season, .. } = layer_vectors();
    assert_eq!(land.tiles.len(), 21 * 3);
    let mut tiles = land.tiles.span();
    while let Some(x) = tiles.pop_front() {
        let at = Coord { alt: false, x: *x, y: *tiles.pop_front().unwrap() };
        let context = crate::commands::BiomeContext {
            climate: fixture_params('layers').biome_climate,
            start_main_at: season.start_main_at,
            day_unit_seconds: season.day_unit_seconds,
        };
        let biome = crate::logic::expedition_rules::land(at, context, land.spacing);
        assert_eq!(biome.into(), *tiles.pop_front().unwrap());
    }
}

import { describe, expect, it } from "bun:test";
import { layoutRefusals, storageLayout, type CairoSources } from "./storage-layout";

const sources: CairoSources = {
  "src/games.cairo": `
    #[starknet::contract]
    pub mod Games {
        #[storage]
        struct Storage {
            #[substorage(v0)]
            entry: Entry::Storage,
        }
    }`,
  "src/entry.cairo": `
    #[starknet::component]
    pub mod Entry {
        #[storage]
        #[allow(starknet::colliding_storage_paths)]
        pub struct Storage {
            #[flat]
            data: crate::state::Storage,
            key: felt252,
        }
    }`,
  "src/state.cairo": `pub type Storage = games_storage::troops::TroopStorage<crate::troops::Army>;`,
  "storage/src/troops.cairo": `
    #[starknet::storage_node]
    pub struct TroopStorage<TArmy> {
        pub armies: Map<(u32, u64), Option<TArmy>>,
        pub days: Map<u32, u64>,
    }`,
  "src/map.cairo": `
    pub const BIOME_SCALE: u128 = 0x100;
    const SIDE: u128 = 2;
    pub fn occupancy_bits(entity: u64, structure: bool) -> u128 {
        entity.into() * SIDE + if structure { 1 } else { 0 }
    }
    pub fn distance(from: u32, to: u32) -> u32 {
        to - from
    }
    fn tier_slot(row: u8) -> (u64, u64) {
        if row == 0 { (0x1, 8) } else { (0x80, 8) }
    }
    fn biome_of(word: u128) -> u128 {
        word / BIOME_SCALE % 16
    }
    fn salted(seed: u256) -> u256 {
        seed + 0x52454c4943
    }`,
  "src/logic/map.cairo": `
    fn reveal(word: u128) -> u128 {
        word / BIOME_SCALE + 1
    }
    fn site_flag(word: u128) -> bool {
        word / 0x20 % 2 == 1
    }`,
  "src/troops.cairo": `
    #[derive(Copy, Drop, starknet::Store)]
    pub struct Army {
        pub kind: ArmyKind,
        pub count: Count,
    }
    #[derive(Copy, Drop, starknet::Store)]
    pub enum ArmyKind {
        #[default]
        Knight,
        Archer,
    }
    pub struct Count {
        pub low: u64, // the low half
        pub high: u64,
    }
    const HALF: u128 = 0x10000000000000000;
    pub impl CountPacking of starknet::storage_access::StorePacking<Count, u128> {
        fn pack(value: Count) -> u128 {
            value.low.into() + value.high.into() * HALF
        }
    }`,
};

function refusals(file: string, from: string, to: string): string[] {
  const text = sources[file]!;
  if (!text.includes(from)) throw new Error(`${file} has no ${from}`);
  return layoutRefusals(storageLayout(sources), storageLayout({ ...sources, [file]: text.replace(from, to) }));
}

const ARMIES = expect.stringMatching(/^storage armies changed: /);

describe("the storage a running chain holds", () => {
  it("is read down to every field, type and packing", () => {
    const packing = "stored by u128 fn pack(value: Count) -> u128 { value.low.into() + value.high.into() * HALF }";
    const kind = "enum ArmyKind { Knight: , Archer:  }";
    const count = `struct Count { low: u64, high: u64 } ${packing} HALF=0x10000000000000000`;
    expect(storageLayout(sources)).toEqual({
      armies: `Map<(u32, u64), Option<struct Army { kind: ${kind}, count: ${count} }>>`,
      days: "Map<u32, u64>",
      key: "felt252",
      "packed by BIOME_SCALE": "0x100",
      "packed by biome_of": "word / BIOME_SCALE % 16 BIOME_SCALE=0x100",
      "packed by site_flag": "0x20",
      "packed by tier_slot": "if row == 0 { (0x1, 8) } else { (0x80, 8) }",
      "packed by occupancy_bits": "entity.into() * SIDE + if structure { 1 } else { 0 } SIDE=2",
    });
  });

  it("may gain a variable, and a variable may move in the source", () => {
    expect(refusals("storage/src/troops.cairo", "pub days", "pub added: Map<u32, bool>,\n pub days")).toEqual([]);
    const moved = {
      ...sources,
      "src/entry.cairo": sources["src/entry.cairo"]!.replace("key: felt252,", ""),
      "src/games.cairo": sources["src/games.cairo"]!.replace(
        "entry: Entry::Storage,",
        "entry: Entry::Storage,\n key: felt252,",
      ),
    };
    expect(layoutRefusals(storageLayout(sources), storageLayout(moved))).toEqual([]);
  });

  it("refuses a variable dropped, renamed or retyped", () => {
    expect(refusals("storage/src/troops.cairo", "pub days: Map<u32, u64>,", "")).toEqual(["storage days removed"]);
    expect(refusals("storage/src/troops.cairo", "pub days", "pub dates")).toEqual(["storage days removed"]);
    expect(refusals("storage/src/troops.cairo", "Map<u32, u64>", "Map<u64, u64>")).toEqual([
      "storage days changed: was Map<u32, u64>, is Map<u64, u64>",
    ]);
  });

  it("refuses a stored type with a field or variant added, dropped, renamed, retyped or reordered", () => {
    for (const [from, to] of [
      ["pub count: Count,", "pub count: Count,\n pub day: u64,"],
      ["pub kind: ArmyKind,", ""],
      ["pub kind:", "pub sort:"],
      ["pub low: u64,", "pub low: u32,"],
      ["pub kind: ArmyKind,\n        pub count: Count,", "pub count: Count,\n pub kind: ArmyKind,"],
      ["Knight,\n        Archer,", "Archer,\n Knight,"],
    ])
      expect(refusals("src/troops.cairo", from!, to!)).toEqual([ARMIES]);
  });

  it("refuses a packing that writes another number for the same value", () => {
    expect(refusals("src/troops.cairo", "= 0x10000000000000000", "= 0x100000000")).toEqual([ARMIES]);
    expect(refusals("src/troops.cairo", "value.low.into() +", "value.high.into() +")).toEqual([ARMIES]);
  });

  it("refuses a plain function or scale that packs a stored number another way, and no other function", () => {
    expect(refusals("src/map.cairo", "= 0x100;", "= 0x200;")).toEqual([
      "storage packed by biome_of changed: was word / BIOME_SCALE % 16 BIOME_SCALE=0x100, is word / BIOME_SCALE % 16 BIOME_SCALE=0x200",
      "storage packed by BIOME_SCALE changed: was 0x100, is 0x200",
    ]);
    expect(refusals("src/map.cairo", "(0x80, 8)", "(0x100, 8)")).toEqual([
      expect.stringMatching(/^storage packed by tier_slot changed: /),
    ]);
    expect(refusals("src/logic/map.cairo", "/ 0x20", "/ 0x40")).toEqual([
      expect.stringMatching(/^storage packed by site_flag changed: /),
    ]);
    const occupancy = [expect.stringMatching(/^storage packed by occupancy_bits changed: /)];
    expect(refusals("src/map.cairo", "SIDE: u128 = 2", "SIDE: u128 = 4")).toEqual(occupancy);
    expect(refusals("src/map.cairo", "{ 1 } else { 0 }", "{ 0 } else { 1 }")).toEqual(occupancy);
    expect(refusals("src/map.cairo", "to - from", "to + from")).toEqual([]);
    expect(refusals("src/map.cairo", "0x52454c4943", "0x52454c4944")).toEqual([]);
    expect(refusals("src/logic/map.cairo", "+ 1", "+ 2")).toEqual([]);
    expect(refusals("src/logic/map.cairo", "== 1", "!= 0")).toEqual([]);
  });

  it("lets a stored key table only grow: every recorded arm keeps its number", () => {
    const shop = `pub fn pack_index(pack: Pack) -> u8 {
        match pack {
            Pack::Small => 0,
            Pack::Large => 1,
        }
    }`;
    const after = (from: string, to: string) =>
      layoutRefusals(
        storageLayout({ ...sources, "src/shop.cairo": shop }),
        storageLayout({ ...sources, "src/shop.cairo": shop.replace(from, to) }),
      );
    const changed = [expect.stringMatching(/^storage packed by pack_index changed: /)];
    expect(after("Pack::Large => 1,", "Pack::Large => 1,\n            Pack::Huge => 2,")).toEqual([]);
    expect(after("Pack::Large => 1,", "Pack::Large => 2,")).toEqual(changed);
    expect(after("Pack::Large => 1,", "Pack::Large => 1,\n            Pack::Huge => 1,")).toEqual(changed);
    expect(after("Pack::Large => 1,", "")).toEqual(changed);
    expect(after("match pack", "match kind")).toEqual(changed);
  });

  it("stops on a type it cannot read", () => {
    expect(() => storageLayout({ ...sources, "src/troops.cairo": "" })).toThrow(
      "Storage type crate::troops::Army in src/entry.cairo has no definition this check can read",
    );
  });
});

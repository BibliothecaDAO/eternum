import { dayOf, HOLLOW_DEPTH, readExpeditionRules, realmPlaceInLayer } from "@bibliothecadao/eternum";
import type { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { getHexDistance, getNeighborHexes, TileOccupier } from "@bibliothecadao/types";

import { ringRulesFacts } from "@/ui/features/frontier/sites/ring-rules-fixture";
import release from "../../../../../../contracts/l3/world-native/schema/release-definition.json";
import { campBeside } from "./sites/site-fixture";
import { spireLoreFact } from "@/ui/features/frontier/research/research-fixture";

type Hex = { col: number; row: number };

const { spacing: LAYER_SPACING, rings } = release.definition.settlement;
export { LAYER_SPACING };
const RINGS_REACH = 3 * rings.width;

/** The fixture realm's army, and the second of day 0 the fixture is read at. */
export const SPIRE_ARMY = 201;
/** The key of the army's tile row, as the spire's day places it: a game that moves the army rewrites this row. */
const SPIRE_ARMY_TILE_KEY = "0x904";
export const SPIRE_DAY_NOW = 350;

/**
 * Realm 7's day 0 (its spire on the home ring around its site), with Ethereal I and II researched, free entry, and its army standing beside the spire, on its tile or three tiles off it,
 * holding the stamina given. The spire card's tests and the game lab's spire both play it.
 */
export const spireDay = ({
  stamina = 100n,
  standing = "beside",
}: { stamina?: bigint; standing?: "beside" | "on" | "away" } = {}) => {
  const { store } = campBeside("Camp", true, stamina);
  store.applyFacts([
    {
      model: "SettlementRules",
      key: "0x2",
      value: { ...store.require("SettlementRules", { game_id: 1 }), spacing: LAYER_SPACING },
    },
  ] as never);
  const rules = readExpeditionRules(store, 1)!;
  const spire = spireBesideHome(store, SPIRE_DAY_NOW);
  const [beside] = getNeighborHexes(spire.col, spire.row);
  const armyTile = {
    beside: { col: beside.col, row: beside.row },
    on: { col: spire.col, row: spire.row },
    away: { col: spire.col + 3, row: spire.row },
  }[standing];
  store.applyFacts([
    spireLoreFact(),
    ...ringRulesFacts(),
    { model: "TileOccupancy", key: "0x75", value: null },
    {
      model: "TileOccupancy",
      key: SPIRE_ARMY_TILE_KEY,
      value: { game_id: 1, alt: false, ...armyTile, entity_id: SPIRE_ARMY, category: 15, is_structure: false },
    },
  ] as never);
  return { store, rules, spire, armyTile };
};

const spireBesideHome = (store: NativeFactStore, now: number): Hex => {
  const site = realmPlaceInLayer(store, store.require("Structure", { game_id: 1, entity_id: 7 }), 0, now)!;
  const { col, row } = getNeighborHexes(site.col, site.row).find((hex) => hex.direction === 0)!;
  return { col, row };
};

/** A recorded discovery replaces the home-ring portal on the selected expedition layer. */
export const recordSpire = (store: NativeFactStore, depth: 0 | 1, spire: Hex, now = SPIRE_DAY_NOW) => {
  store.applyFacts([foundSpire(store, depth, spire, now)] as never);
};

export const foundSpire = (store: NativeFactStore, depth: 0 | 1, spire: Hex, now: number) => ({
  model: "ExpeditionSpire",
  key: `0x5f1${depth}`,
  value: {
    game_id: 1,
    structure_id: 7,
    epoch: dayOf(readExpeditionRules(store, 1)!, now)!.index,
    depth,
    reveals: depth === 0 ? 3 : 0,
    location: { x: spire.col, y: spire.row, alt: false },
  },
});

const cornerOf = (centre: Hex, direction: number): Hex => {
  let corner = centre;
  for (let step = 0; step < RINGS_REACH; step++)
    corner = getNeighborHexes(corner.col, corner.row).find((hex) => hex.direction === direction)!;
  return { col: corner.col, row: corner.row };
};

export const landingThrough = (
  store: NativeFactStore,
  above: Hex,
  depth: 1 | 2,
  now: number,
): { spire: Hex; arrival: Hex } => {
  const realm = store.require("Structure", { game_id: 1, entity_id: 7 });
  const centre = realmPlaceInLayer(store, realm, depth === 1 ? 0 : 1, now)!;
  const below = realmPlaceInLayer(store, realm, depth, now);
  if (!below) throw new Error("The Hollow has a place only for a realm with an Aspect");
  const away = (direction: number) => getHexDistance(above, cornerOf(centre, direction));
  const side = [0, 1, 2, 3, 4, 5].reduce((nearest, next) => (away(next) < away(nearest) ? next : nearest));
  const corner = cornerOf(below, side);
  if (depth === HOLLOW_DEPTH) return { spire: below, arrival: corner };
  const { col, row } = getNeighborHexes(corner.col, corner.row)
    .toSorted((a, b) => a.direction - b.direction)
    .find((hex) => getHexDistance(below, hex) <= RINGS_REACH)!;
  return { spire: corner, arrival: { col, row } };
};

const spireOnLayer = (store: NativeFactStore, depth: 0 | 1 | 2, now: number): { spire: Hex; arrival?: Hex } => {
  const realm = store.require("Structure", { game_id: 1, entity_id: 7 });
  if (depth === HOLLOW_DEPTH) return { spire: realmPlaceInLayer(store, realm, HOLLOW_DEPTH, now)! };
  const surface = spireBesideHome(store, now);
  return depth === 1 ? landingThrough(store, surface, 1, now) : { spire: { col: surface.col + 2, row: surface.row } };
};

export const applySpireDiscovery = (store: NativeFactStore, depth: 0 | 1 | 2, now = SPIRE_DAY_NOW) => {
  const rules = readExpeditionRules(store, 1)!;
  if (!store.get("HomeAspect", { game_id: 1, home: 7n }))
    store.applyFacts([{ model: "HomeAspect", key: "0x5f40", value: { game_id: 1, home: "7", aspect: 1 } }] as never);
  const { spire, arrival } = spireOnLayer(store, depth, now);
  const [beside] = getNeighborHexes(spire.col, spire.row);
  const armyTile = arrival ?? { col: beside.col, row: beside.row };
  const occupancy = store.entityOccupancy(1, SPIRE_ARMY)!;
  if (depth !== 2) recordSpire(store, depth, spire, now);
  store.applyFacts([
    {
      model: "TileOccupancy",
      key: `0x5f2${depth}`,
      value: {
        game_id: 1,
        entity_id: 800 + depth,
        category: TileOccupier.Spire,
        is_structure: false,
        alt: false,
        ...spire,
      },
    },
    { model: "TileOccupancy", key: store.wireKeyOf("TileOccupancy", occupancy)!, value: null },
    {
      model: "TileOccupancy",
      key: `0x5f3${depth}`,
      value: {
        game_id: 1,
        entity_id: SPIRE_ARMY,
        category: TileOccupier.ExplorerKnightT1,
        is_structure: false,
        alt: false,
        col: armyTile.col,
        row: armyTile.row,
      },
    },
  ] as never);
  return { store, rules, spire, armyTile };
};

export const discoveredSpireDay = (depth: 0 | 1 | 2 = 0) => applySpireDiscovery(spireDay().store, depth);

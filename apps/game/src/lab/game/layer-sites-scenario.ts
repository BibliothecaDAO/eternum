import { dayOf, readExpeditionRules } from "@bibliothecadao/eternum";
import {
  BiomeType,
  getHexesWithinRadius,
  getNeighborHexes,
  StructureType,
  TileOccupier,
  RESOURCE_PRECISION_BIGINT,
} from "@bibliothecadao/types";
import { SPIRE_ARMY } from "@/ui/features/frontier/spire-fixture";
import { wire, type LabFact, type LabScenario } from "@/testing/frontier/facts";
import type { NativeFactStore, NativeRows } from "@bibliothecadao/eternum/game-client";
import { armyProgress, revealedTile } from "../../testing/frontier/spire-scenario";
import { layerBiomeAt, type PersonalLayer } from "@/three/terrain/layer-biomes";
import { etherealDepthsScenario } from "./ethereal-depths-scenario";

const GUARD_COUNT = 2_000n * RESOURCE_PRECISION_BIGINT;
const DEPTHS = [0, 1, 2] as const;
const SITES = [
  { category: StructureType.Rift, occupier: TileOccupier.Rift },
  { category: StructureType.Camp, occupier: TileOccupier.Camp },
] as const;

type Hex = { col: number; row: number };
type BiomeClimate = Parameters<typeof layerBiomeAt>[3];
type BiomeOf = (hex: Hex) => string;

const OPEN_RADIUS = 5;
const CLEARANCE = 2;

const biomeOn = (depth: number, climate: BiomeClimate): BiomeOf =>
  depth === 0 ? () => "surface" : ({ col, row }) => layerBiomeAt(depth as PersonalLayer, col, row, climate);

function openTilesOfOneBiome(store: NativeFactStore, around: Hex, biomeOf: BiomeOf, count: number): Hex[] {
  const uniform = getHexesWithinRadius(around.col, around.row, OPEN_RADIUS)
    .map(({ col, row }) => ({ col, row }))
    .filter(({ col, row }) => !store.get("TileOccupancy", { game_id: 1, alt: false, col, row }))
    .filter((hex) => getNeighborHexes(hex.col, hex.row).every((beside) => biomeOf(beside) === biomeOf(hex)));
  for (const biome of new Set(uniform.map(biomeOf))) {
    const chosen: Hex[] = [];
    for (const hex of uniform.filter((candidate) => biomeOf(candidate) === biome)) {
      if (chosen.every((taken) => !isBeside(taken, hex))) chosen.push(hex);
      if (chosen.length === count) return chosen;
    }
  }
  throw new Error("The lab finds no open tiles of one biome on this layer");
}

const isBeside = (from: Hex, to: Hex): boolean =>
  [from, ...getHexesWithinRadius(from.col, from.row, CLEARANCE)].some(
    ({ col, row }) => col === to.col && row === to.row,
  );

const rowFact = <Model extends keyof NativeRows>(model: Model, key: string, value: NativeRows[Model]): LabFact => ({
  model,
  key,
  value: wire(value),
});

export function layerSitesScenario(daySpent: number): LabScenario {
  const scenario = etherealDepthsScenario();
  const { store } = scenario;
  store.applyFacts([1, 2, 3].map((depth) => ({ model: "TileOccupancy", key: `0xef${depth}`, value: null })) as never);
  const rules = readExpeditionRules(store, 1)!;
  const army = store.entityOccupancy(1, SPIRE_ARMY)!;
  const troops = store.require("ExplorerTroops", { game_id: 1, explorer_id: BigInt(SPIRE_ARMY) });
  const day = store.require("ArmyDay", { game_id: 1, explorer_id: BigInt(SPIRE_ARMY) });
  const climate = store.require("SliceRules", { game_id: 1 }).biome_climate_config;
  const realm = store.require("Structure", { game_id: 1, entity_id: 7 });
  const facts: LabFact[] = DEPTHS.flatMap((depth) => {
    const at = { col: army.col, row: army.row + depth * rules.spacing };
    const ground =
      depth === 0
        ? getHexesWithinRadius(at.col, at.row, OPEN_RADIUS + 1)
            .filter(({ col, row }) => !store.get("TileOpt", { game_id: 1, alt: false, col, row }))
            .map((hex, index) => revealedTile(`0xa0${index.toString(16).padStart(3, "0")}`, hex, BiomeType.Grassland))
        : [];
    const [riftAt, campAt, armyAt] = openTilesOfOneBiome(store, at, biomeOn(depth, climate), 3);
    const sites = [riftAt, campAt].flatMap((place, index) => {
      const { category, occupier } = SITES[index]!;
      const entity = BigInt(950 + depth * 10 + index);
      const key = (part: number) => `0xa${depth}${index}${part}`;
      const { col, row } = place!;
      return [
        rowFact("Structure", key(0), {
          ...realm,
          entity_id: entity,
          owner: 0n,
          base: { ...realm.base, category, level: 0, troop_max_guard_count: 1 },
        }),
        rowFact("TileOccupancy", key(1), {
          game_id: 1,
          alt: false,
          col,
          row,
          entity_id: entity,
          category: occupier,
          is_structure: true,
        }),
        rowFact("ExpeditionSite", key(2), {
          game_id: 1,
          entity_id: entity,
          category,
          initial_guard_count: GUARD_COUNT,
          alt: false,
          col,
          row,
          clear: null,
        }),
        rowFact("Guard", key(3), {
          game_id: 1,
          structure_id: entity,
          slot: 0,
          troops: { ...troops.troops, count: GUARD_COUNT },
          destroyed_tick: 0,
          oaths: 0,
          antidote: { rank: 0, expires_at: 0n },
        }),
      ];
    });
    const explorer = BigInt(980 + depth);
    const layerArmy =
      depth === 0
        ? []
        : [
            rowFact("ExplorerTroops", `0xa${depth}90`, {
              ...troops,
              explorer_id: explorer,
              troops: { ...troops.troops, stamina: { Inline: { amount: 100n, settled_at: 0, remainder: 0 } } },
            }),
            rowFact("ArmyDay", `0xa${depth}92`, { ...day, explorer_id: explorer }),
            armyProgress(store, Number(explorer)),
            rowFact("TileOccupancy", `0xa${depth}91`, {
              game_id: 1,
              alt: false,
              col: armyAt!.col,
              row: armyAt!.row,
              entity_id: explorer,
              category: TileOccupier.ExplorerKnightT1,
              is_structure: false,
            }),
          ];
    return [...ground, ...sites, ...layerArmy];
  });
  store.applyFacts(facts as never);
  const { start, end } = dayOf(rules, scenario.startsAt)!;
  return { ...scenario, startsAt: Math.round(start + (end - start) * daySpent) };
}

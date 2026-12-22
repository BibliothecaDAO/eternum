import { expeditionCenter, isInTheDark, readExpeditionRules, realmPlaceInLayer } from "@bibliothecadao/eternum";
import type { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import {
  BiomeType,
  getHexDistance,
  getHexesWithinRadius,
  RESOURCE_PRECISION_BIGINT,
  ResourcesIds,
  StructureType,
  TileOccupier,
  TroopType,
} from "@bibliothecadao/types";
import { type LabCommand, type LabFact, type LabScenario, wire } from "@/testing/frontier/facts";
import { SPIRE_ARMY } from "@/ui/features/frontier/spire-fixture";
import { ringRulesFacts } from "@/ui/features/frontier/sites/ring-rules-fixture";
import { exploreTile } from "./actions-scenario";
import { etherealDepthsScenario } from "./ethereal-depths-scenario";
import { armyDay, armyProgress, revealedTile, spireTile } from "./spire-scenario";

type Hex = { col: number; row: number };
type Foe = { up: number; right: number; category: StructureType; occupier: TileOccupier; guard: TroopType };

const RINGS_REACH = 15;
const ARMY_IN_THE_DARK = { up: 19, right: 0 };
const ARMY_ON_THE_LINE = { up: 13, right: -1 };
const SPIRE_UP = { up: 14, right: 2 };
const ARMY_ON_THE_LINE_ID = 983;
const FIRST_FOE = 970;
const GUARD_TROOPS = 9_000n * RESOURCE_PRECISION_BIGINT;
const BEASTS = { category: StructureType.Beasts, occupier: TileOccupier.Beasts, guard: TroopType.Knight };
const CAMP = { category: StructureType.Camp, occupier: TileOccupier.Camp, guard: TroopType.Knight };
const RIFT = { category: StructureType.Rift, occupier: TileOccupier.Rift, guard: TroopType.Archer };
const FOES: readonly Foe[] = [
  { up: 17, right: 2, ...BEASTS },
  { up: 19, right: -3, ...CAMP },
  { up: 17, right: -1, ...RIFT },
  { up: 12, right: 1, ...BEASTS },
  { up: 8, right: -1, ...CAMP },
];

const from = (centre: Hex, { up, right }: { up: number; right: number }): Hex => ({
  col: centre.col + right,
  row: centre.row - up,
});

const isOpened = (depth: number, centre: Hex, hex: Hex): boolean => {
  const steps = getHexDistance(hex, centre);
  const right = Math.abs(hex.col - centre.col);
  const nearTheMiddle = depth === 0 ? steps <= 5 : right < 2;
  return hex.row <= centre.row && (nearTheMiddle || right < (steps > 10 ? 5 : 4));
};

const groundAt = (centre: Hex, { col, row }: Hex): BiomeType => {
  const up = centre.row - row;
  if (up > 7 && up < 13 && col < centre.col - 1) return BiomeType.Ocean;
  if (up > 6 && col > centre.col + 1) return BiomeType.Snow;
  return up > 3 && up < 9 ? BiomeType.TemperateDeciduousForest : BiomeType.Grassland;
};

export function mapRingsScenario(depth: 0 | 1 | 2): LabScenario {
  const scenario = etherealDepthsScenario();
  const { store, startsAt } = scenario;
  const realm = store.require("Structure", { game_id: 1, entity_id: 7 });
  const layerPlace = realmPlaceInLayer(store, realm, depth, startsAt)!;
  const centre = expeditionCenter(readExpeditionRules(store, 1)!, layerPlace);
  emptyTheMap(store);
  const lone = [ARMY_IN_THE_DARK, ...FOES].map((place) => from(centre, place));
  const opened = [
    ...lone,
    ...[centre, ...getHexesWithinRadius(centre.col, centre.row, RINGS_REACH)].filter((hex) =>
      isOpened(depth, centre, hex),
    ),
  ];
  const tiles = [...new Map(opened.map(({ col, row }) => [`${col}:${row}`, { col, row }])).values()];
  store.applyFacts([
    ...ringRulesFacts(),
    noLaborYet,
    ...tiles.map((hex, index) =>
      revealedTile(`0xb1${index.toString(16).padStart(4, "0")}`, hex, groundAt(centre, hex)),
    ),
    ...FOES.flatMap((foe, index) => foeStanding(store, foe, from(centre, foe), FIRST_FOE + index)),
    ...tiredArmyOnTheLine(store, from(centre, ARMY_ON_THE_LINE), startsAt),
    armyOccupies("0xb2001", from(centre, ARMY_IN_THE_DARK), SPIRE_ARMY, TileOccupier.ExplorerKnightT1),
    spireTile("0xb2005", depth === 2 ? centre : from(centre, SPIRE_UP), 900),
  ] as never);
  return {
    ...scenario,
    opensOn: from(centre, { up: 17, right: 0 }),
    answer: (command, chain, now) =>
      command.kind === "Explore" ? exploreTheDark(command, chain, now) : scenario.answer(command, chain, now),
  };
}

const noLaborYet: LabFact = {
  model: "ResourceBalance",
  key: "0xb5001",
  value: wire({ game_id: 1, entity_id: 7, resource_type: ResourcesIds.Labor, balance: 0n }),
};

const emptyTheMap = (store: NativeFactStore) => {
  const gone = (
    model: "TileOpt" | "TileOccupancy",
    row: { game_id: number; alt: boolean; col: number; row: number },
  ) => ({
    model,
    key: store.wireKeyOf(model, row)!,
    value: null,
  });
  store.applyFacts([
    ...[...store.rows("TileOpt")].map((tile) => gone("TileOpt", tile)),
    ...[...store.rows("TileOccupancy")]
      .filter((tile) => tile.category === TileOccupier.Spire || Number(tile.entity_id) === SPIRE_ARMY)
      .map((tile) => gone("TileOccupancy", tile)),
  ] as never);
};

const armyOccupies = (key: string, hex: Hex, entity: number, category: TileOccupier): LabFact => ({
  model: "TileOccupancy",
  key,
  value: wire({ game_id: 1, alt: false, ...hex, entity_id: entity, category, is_structure: false }),
});

const tiredArmyOnTheLine = (store: NativeFactStore, hex: Hex, now: number): LabFact[] => {
  const army = store.require("ExplorerTroops", { game_id: 1, explorer_id: BigInt(SPIRE_ARMY) });
  return [
    {
      model: "ExplorerTroops",
      key: "0xb2002",
      value: wire({
        ...army,
        explorer_id: BigInt(ARMY_ON_THE_LINE_ID),
        troops: { ...army.troops, stamina: { Inline: { amount: 10n, settled_at: now, remainder: 0 } } },
      }),
    },
    armyDay(store, ARMY_ON_THE_LINE_ID),
    armyProgress(store, ARMY_ON_THE_LINE_ID),
    armyOccupies("0xb2004", hex, ARMY_ON_THE_LINE_ID, TileOccupier.ExplorerPaladinT1),
  ];
};

const foeStanding = (
  store: NativeFactStore,
  { category, occupier, guard }: Foe,
  hex: Hex,
  entity: number,
): LabFact[] => {
  const realm = store.require("Structure", { game_id: 1, entity_id: 7 });
  const { troops } = store.require("ExplorerTroops", { game_id: 1, explorer_id: BigInt(SPIRE_ARMY) });
  const key = (part: number) => `0xb3${entity}${part}`;
  return [
    {
      model: "Structure",
      key: key(1),
      value: wire({
        ...realm,
        entity_id: entity,
        owner: 0n,
        base: { ...realm.base, category, level: 0, troop_max_guard_count: 1 },
      }),
    },
    {
      model: "TileOccupancy",
      key: key(2),
      value: wire({ game_id: 1, alt: false, ...hex, entity_id: entity, category: occupier, is_structure: true }),
    },
    {
      model: "ExpeditionSite",
      key: key(3),
      value: wire({
        game_id: 1,
        entity_id: entity,
        category,
        initial_guard_count: GUARD_TROOPS,
        alt: false,
        ...hex,
        clear: null,
      }),
    },
    {
      model: "Guard",
      key: key(4),
      value: wire({
        game_id: 1,
        structure_id: entity,
        slot: 0,
        troops: {
          ...troops,
          category: guard,
          count: GUARD_TROOPS,
          stamina: { Inline: { amount: 100n, settled_at: 0, remainder: 0 } },
        },
        destroyed_tick: 0,
        oaths: 0,
        antidote: { rank: 0, expires_at: 0n },
      }),
    },
  ];
};

const exploreTheDark = (command: LabCommand, chain: NativeFactStore, now: number): LabFact[] => {
  const left = chain.entityOccupancy(1, Number(command.fields.explorer_id))!;
  const explored = exploreTile(command, chain, now);
  const reached = explored.find(({ model }) => model === "TileOpt")!.value as Hex;
  const rules = readExpeditionRules(chain, 1)!;
  return [
    ...explored,
    ...(isInTheDark(rules, left) ? [tileClosed(chain, left)] : []),
    ...(isInTheDark(rules, reached) ? [darkOpened(chain, expeditionCenter(rules, reached))] : []),
  ];
};

const tileClosed = (chain: NativeFactStore, { col, row }: Hex): LabFact => {
  const tile = { game_id: 1, alt: false, col, row };
  return { model: "TileOpt", key: chain.wireKeyOf("TileOpt", tile)!, value: wire({ ...tile, data: 0n }) };
};

const darkOpened = (chain: NativeFactStore, centre: Hex): LabFact => {
  const key = { game_id: 1, alt: false, ...centre };
  const opened = (chain.get("ExpeditionDark", key)?.opened ?? 0) + 1;
  return {
    model: "ExpeditionDark",
    key: chain.wireKeyOf("ExpeditionDark", key) ?? "0xb4001",
    value: wire({ ...key, opened }),
  };
};

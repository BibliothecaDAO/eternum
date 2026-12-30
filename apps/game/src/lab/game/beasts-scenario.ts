import {
  BiomeType,
  getNeighborHexes,
  StructureType,
  TileOccupier,
  type TroopType,
  RESOURCE_PRECISION_BIGINT,
  ResourcesIds,
} from "@bibliothecadao/types";
import { ResourceManager } from "@bibliothecadao/eternum";
import { type LabFact, type LabScenario, wire } from "@/testing/frontier/facts";
import { SPIRE_ARMY } from "@/ui/features/frontier/spire-fixture";
import { fight } from "./after-battle-scenario";
import { revealedTile, spireScenario } from "./spire-scenario";

const TROOPS = 1_000n;
const LAB_BEASTS: readonly { entity: number; guard: TroopType; cleared: boolean }[] = [
  { entity: 961, guard: "Knight", cleared: false },
  { entity: 962, guard: "Archer", cleared: false },
  { entity: 963, guard: "Knight", cleared: true },
  { entity: 964, guard: "Archer", cleared: true },
];

const WHEAT_ROOM = 100n * RESOURCE_PRECISION_BIGINT;

const almostFullWheatStore = (store: LabScenario["store"]): LabFact => {
  const key = { game_id: 1, entity_id: 7, resource_type: ResourcesIds.Wheat };
  const limit = new ResourceManager(store, 7, 1).storeLimit(ResourcesIds.Wheat);
  if (limit === undefined) throw new Error("The lab's realm has no wheat store");
  return {
    model: "ResourceBalance",
    key: store.wireKeyOf("ResourceBalance", key)!,
    value: wire({ ...key, balance: limit - WHEAT_ROOM }),
  };
};

export const beastsScenario = (): LabScenario => {
  const game = spireScenario();
  const { store } = game;
  const stands = store.entityOccupancy(1, SPIRE_ARMY)!;
  const around = getNeighborHexes(stands.col, stands.row);
  const unseen = around.filter(({ col, row }) => !store.get("TileOpt", { game_id: 1, alt: false, col, row }));
  const open = around.filter(({ col, row }) => !store.get("TileOccupancy", { game_id: 1, alt: false, col, row }));
  const places = LAB_BEASTS.map((beast, index) => {
    const at = open[index];
    if (!at) throw new Error("The lab finds no four open tiles beside the spire's army");
    return { ...beast, at };
  });
  const realm = store.require("Structure", { game_id: 1, entity_id: 7 });
  const { troops } = store.require("ExplorerTroops", { game_id: 1, explorer_id: BigInt(SPIRE_ARMY) });
  const facts = places.flatMap(({ entity, guard, cleared, at }): LabFact[] => {
    const tile = { alt: false, col: at.col, row: at.row };
    const site: LabFact[] = [
      {
        model: "ExpeditionSite",
        key: `0xbe${entity}1`,
        value: wire({
          game_id: 1,
          entity_id: entity,
          category: StructureType.Beasts,
          initial_guard_count: TROOPS * RESOURCE_PRECISION_BIGINT,
          ...tile,
          clear: cleared ? { explorer_id: SPIRE_ARMY, home_id: 7, reward: null } : null,
        }),
      },
      {
        model: "Guard",
        key: `0xbe${entity}2`,
        value: wire({
          game_id: 1,
          structure_id: entity,
          slot: 0,
          troops: { ...troops, category: guard, count: cleared ? 0n : TROOPS * RESOURCE_PRECISION_BIGINT },
          destroyed_tick: 0,
          oaths: 0,
        }),
      },
    ];
    if (cleared) return site;
    return [
      ...site,
      {
        model: "Structure",
        key: `0xbe${entity}3`,
        value: wire({
          ...realm,
          entity_id: entity,
          owner: "0x0",
          base: { ...realm.base, category: StructureType.Beasts, level: 0, troop_max_guard_count: 1 },
        }),
      },
      {
        model: "TileOccupancy",
        key: `0xbe${entity}4`,
        value: wire({ game_id: 1, ...tile, entity_id: entity, category: TileOccupier.Beasts, is_structure: true }),
      },
    ];
  });
  store.applyFacts([
    ...unseen.map((hex, index) => revealedTile(`0xbe0${index}`, hex, BiomeType.Grassland)),
    ...facts,
    almostFullWheatStore(store),
  ] as never);
  return {
    ...game,
    history: places.map(({ entity, guard, cleared, at }, index) =>
      fight(
        game.startsAt - 60 * (index + 1),
        10 + index,
        { player: game.player, army: SPIRE_ARMY, site: entity, coord: at },
        [
          [2_000n, 1_500n],
          [TROOPS, cleared ? 0n : 400n],
        ],
        guard,
      ),
    ),
  };
};

import { SPIRE_ARMY } from "@/ui/features/frontier/spire-fixture";
import { BiomeType, getNeighborHexes, StructureType, TileOccupier } from "@bibliothecadao/types";
import { reinforceScenario } from "./reinforce-scenario";
import { revealedTile } from "./spire-scenario";
import { wire, type LabScenario } from "@/testing/frontier/facts";

export const SUPPLY_POST = 711;

export function supplyPostScenario(): LabScenario {
  const game = reinforceScenario();
  const { store } = game;
  const { spacing } = store.require("SettlementRules", { game_id: 1 });
  const occupancy = store.entityOccupancy(1, SPIRE_ARMY)!;
  const positionKey = store.wireKeyOf("TileOccupancy", {
    game_id: 1,
    alt: occupancy.alt,
    col: occupancy.col,
    row: occupancy.row,
  })!;
  const position = { ...occupancy, col: occupancy.col + 5, row: occupancy.row + spacing };
  const boss = getNeighborHexes(position.col, position.row)[0]!;
  const site = {
    game_id: 1,
    entity_id: BigInt(SUPPLY_POST),
    category: StructureType.VeilBoss,
    initial_guard_count: 13_000_000_000_000n,
    alt: false,
    col: boss.col,
    row: boss.row,
    clear: null,
  };
  store.applyFacts([
    { model: "TileOccupancy", key: positionKey, value: null },
    { model: "TileOccupancy", key: "0x1ac02", value: wire(position) },
    {
      model: "TileOccupancy",
      key: "0x1ac03",
      value: wire({
        game_id: 1,
        alt: false,
        col: boss.col,
        row: boss.row,
        entity_id: BigInt(SUPPLY_POST),
        category: TileOccupier.SupplyPost,
        is_structure: true,
      }),
    },
    ...[position, ...getNeighborHexes(position.col, position.row)].map((hex, index) =>
      revealedTile(`0x1ad${index}`, hex, BiomeType.Grassland),
    ),
    {
      model: "ExpeditionSite",
      key: "0x1ab96",
      value: wire({
        ...site,
        clear: {
          home_id: 7n,
          explorer_id: BigInt(SPIRE_ARMY),
          reward: null,
        },
      }),
    },
  ] as never);
  return { ...game, opensOn: position };
}

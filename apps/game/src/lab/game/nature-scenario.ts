import { BUILDINGS_CENTER, BuildingType, getNeighborHexes } from "@bibliothecadao/types";
import { wire, type LabScenario } from "@/testing/frontier/facts";
import { packedCounts } from "./realm-scenario";
import { townScenario } from "./town-scenario";

export function natureScenario(): LabScenario {
  const game = townScenario();
  const { store } = game;
  const ring = getNeighborHexes(BUILDINGS_CENTER[0]!, BUILDINGS_CENTER[1]!);
  const realm = { game_id: 1, entity_id: 7 };
  store.applyFacts([
    ...[...store.entries("Building")]
      .filter(([, { inner_col, inner_row }]) => ring.some(({ col, row }) => col === inner_col && row === inner_row))
      .map(([, building]) => ({
        model: "Building",
        key: store.wireKeyOf("Building", building)!,
        value: wire({ ...building, category: BuildingType.ResourceWheat }),
      })),
    {
      model: "StructureBuildings",
      key: store.wireKeyOf("StructureBuildings", realm)!,
      value: wire({
        ...store.require("StructureBuildings", realm),
        ...packedCounts([BuildingType.ResourceLabor, ...ring.map(() => BuildingType.ResourceWheat)]),
      }),
    },
  ] as never);
  return game;
}

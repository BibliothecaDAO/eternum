import {
  BUILDINGS_CENTER,
  BuildingType,
  RealmLevels,
  RESOURCE_PRECISION_BIGINT,
  ResourcesIds,
} from "@bibliothecadao/types";
import { type LabFact, type LabScenario, wire } from "@/testing/frontier/facts";
import { type Answer, placeBuilding } from "./actions-scenario";
import { freedPets, housePet } from "./meadow-answers";
import { catchFish, fullPond, keepFish, pondFact } from "./fishing-answers";
import { laterBuildingCounts, packedCounts } from "./realm-scenario";
import { spireScenario } from "./spire-scenario";
import { demolish } from "./upkeep-scenario";

const REALM = { game_id: 1, entity_id: 7 };

const ANSWERS: Partial<Record<string, Answer>> = {
  CreateBuilding: placeBuilding,
  DestroyBuilding: demolish,
  HousePet: housePet,
  CatchFish: catchFish,
  KeepFish: keepFish,
};

const LAKE_ROW = 13;

const LABOR_HELD = 200_000n * RESOURCE_PRECISION_BIGINT;

const BOARD: readonly { readonly row: number; readonly from: number; readonly standing: readonly BuildingType[] }[] = [
  { row: 10, from: 8, standing: [BuildingType.Pond] },
  {
    row: 11,
    from: 9,
    standing: [BuildingType.ResourceWheat, BuildingType.ResourceLabor, BuildingType.ResourceKnightT1],
  },
  { row: 12, from: 7, standing: [BuildingType.Garden, BuildingType.Garden, BuildingType.Garden] },
  { row: 13, from: 8, standing: [BuildingType.Pond, BuildingType.Pond] },
  { row: 13, from: 11, standing: [BuildingType.Pasture, BuildingType.Pasture] },
  { row: 9, from: 11, standing: [BuildingType.Tavern] },
];

export const naturePlacesScenario = (): LabScenario => {
  const game = spireScenario();
  const realm = game.store.require("Structure", REALM);
  const keep = { col: BUILDINGS_CENTER[0]!, row: BUILDINGS_CENTER[1]!, category: BuildingType.ResourceLabor };
  const placed = BOARD.flatMap(({ row, from, standing }) =>
    standing.map((category, index) => ({ col: from + index, row, category })),
  );
  const standing = [keep, ...placed].map(({ category }) => category);
  const facts: LabFact[] = [
    { model: "Structure", key: "0x7", value: wire({ ...realm, base: { ...realm.base, level: RealmLevels.Empire } }) },
    ...[keep, ...placed].map(({ col, row, category }, index) => ({
      model: "Building",
      key: `0x1abc${index.toString(16)}`,
      value: {
        game_id: REALM.game_id,
        structure_id: String(REALM.entity_id),
        inner_col: col,
        inner_row: row,
        category,
        paused: false,
        labor_paid: "0",
      },
    })),
    {
      model: "StructureBuildings",
      key: game.store.wireKeyOf("StructureBuildings", REALM)!,
      value: wire({ ...game.store.require("StructureBuildings", REALM), ...packedCounts(standing) }),
    },
    laterBuildingCounts("0x1abd", REALM.entity_id, standing),
    {
      model: "ResourceBalance",
      key: "0x1abe",
      value: { ...REALM, resource_type: ResourcesIds.Labor, balance: String(LABOR_HELD) },
    },
  ];
  const meadow = placed.find(({ category }) => category === BuildingType.Pasture)!;
  facts.push(...freedPets(game.store, String(REALM.entity_id), meadow));
  const lake = placed.filter(({ row, category }) => row === LAKE_ROW && category === BuildingType.Pond);
  facts.push(...lake.map((pond, index) => pondFact(game.store, String(REALM.entity_id), pond, fullPond(index))));
  game.store.applyFacts(facts as never);
  return {
    ...game,
    answer: (command, chain, now) => (ANSWERS[command.kind] ?? game.answer)(command, chain, now),
  };
};

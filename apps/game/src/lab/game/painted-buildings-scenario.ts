import {
  BUILDINGS_CENTER,
  BuildingType,
  FRONTIER_BUILDING_TYPES,
  getHexesWithinRadius,
  getNeighborHexes,
  TileOccupier,
  StructureType,
  RESOURCE_PRECISION_BIGINT,
} from "@bibliothecadao/types";
import { nativeResearchConstants as research } from "@bibliothecadao/eternum/game-client";
import { type LabFact, type LabScenario, wire } from "@/testing/frontier/facts";
import { laterBuildingCounts, packedCounts } from "./realm-scenario";
import { spireScenario } from "./spire-scenario";
import { researchedFact } from "@/ui/features/frontier/research/research-fixture";

/** A built Kingdom and its nearby sites, using the game's own board, map and placement controls, on the given ground. */
export const paintedBuildingsScenario = (): LabScenario => {
  const game = spireScenario();
  const plots = getHexesWithinRadius(BUILDINGS_CENTER[0], BUILDINGS_CENTER[1], 2).filter(
    ({ col, row }) => col !== BUILDINGS_CENTER[0] || row !== BUILDINGS_CENTER[1],
  );
  const realm = game.store.require("Structure", { game_id: 1, entity_id: 7 });
  const neighbors = getNeighborHexes(game.opensOn.col, game.opensOn.row);
  const facts: LabFact[] = [
    {
      model: "TileOccupancy",
      key: "0x1ab69",
      value: {
        game_id: 1,
        alt: false,
        col: neighbors[4].col,
        row: neighbors[4].row,
        entity_id: 710,
        category: TileOccupier.Ruin,
        is_structure: true,
      },
    },
    {
      model: "Building",
      key: "0x1ab89",
      value: {
        game_id: 1,
        structure_id: "7",
        inner_col: BUILDINGS_CENTER[0],
        inner_row: BUILDINGS_CENTER[1],
        category: BuildingType.ResourceLabor,
        paused: false,
        labor_paid: "0",
      },
    },
    {
      model: "Structure",
      key: "0x1ab67",
      value: wire({
        ...realm,
        entity_id: 710,
        owner: "0x0",
        base: { ...realm.base, category: StructureType.Ruin, level: 0 },
      }),
    },
    {
      model: "ExpeditionSite",
      key: "0x1ab68",
      value: {
        game_id: 1,
        entity_id: 710,
        category: StructureType.Ruin,
        initial_guard_count: "0",
        alt: false,
        col: neighbors[4].col,
        row: neighbors[4].row,
        clear: null,
      },
    },
    { model: "Structure", key: "0x7", value: wire({ ...realm, base: { ...realm.base, level: 2 } }) },
    researchedFact(research.FIELDS_RESEARCH, 3),
    researchedFact(research.TOOLS_RESEARCH, 3),
    researchedFact(research.CONSCRIPTION_RESEARCH, 3),
    ...FRONTIER_BUILDING_TYPES.map((category, index) => ({
      model: "Building",
      key: `0x1abb${index}`,
      value: {
        game_id: 1,
        structure_id: "7",
        inner_col: plots[index].col,
        inner_row: plots[index].row,
        category,
        paused: false,
        labor_paid: String(2_000n * RESOURCE_PRECISION_BIGINT),
      },
    })),
    {
      model: "StructureBuildings",
      key: game.store.wireKeyOf("StructureBuildings", { game_id: 1, entity_id: 7 })!,
      value: wire({
        ...game.store.require("StructureBuildings", { game_id: 1, entity_id: 7 }),
        ...packedCounts([BuildingType.ResourceLabor, ...FRONTIER_BUILDING_TYPES]),
      }),
    },
    laterBuildingCounts("0x1abd", 7, FRONTIER_BUILDING_TYPES),
  ];
  const occupied = new Set([...game.store.rows("TileOccupancy")].map((tile) => `${tile.col},${tile.row}`));
  const sitePlots = getHexesWithinRadius(game.opensOn.col, game.opensOn.row, 2).filter(
    ({ col, row }) =>
      !occupied.has(`${col},${row}`) && !neighbors.some((neighbor) => neighbor.col === col && neighbor.row === row),
  );
  // Frontier's sites as its contracts make them: nobody's, guarded, each with its expedition site. A weak camp the army
  // beats, a strong one it does not, and a rift.
  const army = [...game.store.rows("ExplorerTroops")][0];
  for (const [index, { category, guard }] of [
    { category: StructureType.Camp, guard: 300n },
    { category: StructureType.Camp, guard: 4_000n },
    { category: StructureType.Rift, guard: 1_600n },
  ].entries()) {
    const position = sitePlots[index];
    const entityId = 711 + index;
    const count = String(guard * RESOURCE_PRECISION_BIGINT);
    facts.push(
      {
        model: "Structure",
        key: `0x1ac${index}0`,
        value: wire({
          ...realm,
          entity_id: entityId,
          owner: "0x0",
          base: { ...realm.base, category, level: 0, troop_max_guard_count: 1 },
        }),
      },
      {
        model: "TileOccupancy",
        key: `0x1ac${index}1`,
        value: {
          game_id: 1,
          alt: false,
          col: position.col,
          row: position.row,
          entity_id: entityId,
          category: category === StructureType.Camp ? TileOccupier.Camp : TileOccupier.Rift,
          is_structure: true,
        },
      },
      {
        model: "ExpeditionSite",
        key: `0x1ac${index}2`,
        value: {
          game_id: 1,
          entity_id: entityId,
          category,
          initial_guard_count: count,
          alt: false,
          col: position.col,
          row: position.row,
          clear: null,
        },
      },
      {
        model: "Guard",
        key: `0x1ac${index}3`,
        value: wire({
          game_id: 1,
          structure_id: entityId,
          slot: 0,
          troops: { ...army.troops, count },
          destroyed_tick: 0,
          oaths: 0,
        }),
      },
    );
  }
  game.store.applyFacts(facts as never);
  return game;
};

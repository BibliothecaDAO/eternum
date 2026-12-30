import type { HeraldHistoryEvent } from "@bibliothecadao/eternum/game-sync";
import {
  BUILDINGS_CENTER,
  BuildingType,
  FRONTIER_BUILDING_TYPES,
  getHexesWithinRadius,
  getNeighborHexes,
} from "@bibliothecadao/types";

import { type LabFact, type LabScenario, wire } from "@/testing/frontier/facts";
import { paintedBuildingsScenario } from "./painted-buildings-scenario";
import { raceBetween } from "./race-scenario";
import { castlePriced, laterBuildingCounts, packedCounts } from "./realm-scenario";
import { researchedFact } from "@/ui/features/frontier/research/research-fixture";

/** The neighbour whose realm the player visits, and the realm. */
export const NEIGHBOUR = "0x222";
export const NEIGHBOUR_REALM = 8;

const TURNED_BY = 5;
const NEIGHBOUR_BUILDINGS = [
  ...FRONTIER_BUILDING_TYPES.slice(TURNED_BY),
  ...FRONTIER_BUILDING_TYPES.slice(0, TURNED_BY),
];

const PLAYER_WITH_NO_REALM = "0x333";
const NEIGHBOUR_ARMY = 9_101n;

export const watchingScenario = (): LabScenario => {
  const game = visitScenario();
  const { store, opensOn } = game;
  const army = [...store.rows("ExplorerTroops")][0]!;
  const stands = store.entityOccupancy(1, Number(army.explorer_id))!;
  const [here, there] = getNeighborHexes(opensOn.col, opensOn.row).filter(
    ({ col, row }) => !store.get("TileOccupancy", { game_id: 1, alt: false, col, row }),
  );
  const standsAt = (key: string, { col, row }: { col: number; row: number }, entity: bigint) => ({
    model: "TileOccupancy",
    key,
    value: wire({ ...stands, col, row, entity_id: entity }),
  });
  store.applyFacts([
    { model: "TileOccupancy", key: store.wireKeyOf("TileOccupancy", stands)!, value: null },
    standsAt("0x1ad8", here!, army.explorer_id),
    standsAt("0x1ad9", there!, NEIGHBOUR_ARMY),
    ...ARMY_MODELS.map((model, at) => ({
      model,
      key: `0x1ada${at}`,
      value: wire({
        ...store.require(model, { game_id: 1, explorer_id: army.explorer_id }),
        explorer_id: NEIGHBOUR_ARMY,
        ...(model === "ExplorerTroops" && { owner: BigInt(NEIGHBOUR_REALM) }),
      }),
    })),
  ] as never);
  return { ...game, player: PLAYER_WITH_NO_REALM, history: [game.player, NEIGHBOUR].map(realmCreated) };
};

const ARMY_MODELS = ["ExplorerTroops", "ArmyProgress", "ArmyDay", "ArmyCombat"] as const;

const realmCreated = (owner: string, index: number): HeraldHistoryEvent => ({
  block_number: index + 1,
  event_index: 0,
  transaction_index: 0,
  transaction_hash: `0x${index + 1}`,
  game_id: "0x1",
  model: "StoryEvent",
  value: { owner, story: { RealmCreatedStory: { coord: { x: "0x1", y: "0x1", alt: false } } } },
});

export const visitScenario = (): LabScenario => {
  const game = paintedBuildingsScenario();
  const realm = game.store.require("Structure", { game_id: 1, entity_id: 7 });
  const plots = getHexesWithinRadius(BUILDINGS_CENTER[0], BUILDINGS_CENTER[1], 2).filter(
    ({ col, row }) => col !== BUILDINGS_CENTER[0] || row !== BUILDINGS_CENTER[1],
  );
  const facts: LabFact[] = [
    ...castlePriced(),
    ...raceBetween([
      { home: 7, aspect: 1, glory: 3_750 },
      { home: NEIGHBOUR_REALM, aspect: 2, glory: 1_250 },
    ]),
    {
      model: "Structure",
      key: "0x1ad0",
      // Its own Realm, so its name tells it from the player's on the strip and the panel.
      value: wire({
        ...realm,
        entity_id: NEIGHBOUR_REALM,
        owner: NEIGHBOUR,
        metadata: { ...realm.metadata, realm_id: realm.metadata.realm_id + 1 },
      }),
    },
    {
      model: "StructureBuildings",
      key: "0x1ad1",
      value: wire({
        game_id: 1,
        entity_id: NEIGHBOUR_REALM,
        ...packedCounts([BuildingType.ResourceLabor, ...NEIGHBOUR_BUILDINGS]),
        population: { current: 4, max: 6 },
      }),
    },
    laterBuildingCounts("0x1ad6", NEIGHBOUR_REALM, NEIGHBOUR_BUILDINGS),
    // What the realm holds and makes, as a visit streams it: the player's realm's, so its cards read as the player's do.
    ...RESOURCE_MODELS.flatMap((model, at) =>
      ownRealmRows(game.store, model).map((row, index) => ({
        model,
        key: `0x1ad5${at}${index.toString(16).padStart(2, "0")}`,
        value: wire({ ...row, entity_id: NEIGHBOUR_REALM }),
      })),
    ),
    ...ownResearch(game.store).map(({ row, level }) => researchedFact(row, level, NEIGHBOUR_REALM)),
    // The castle stands on the centre plot, as the player's does (painted-buildings-scenario).
    {
      model: "Building",
      key: "0x1ad3",
      value: {
        game_id: 1,
        structure_id: String(NEIGHBOUR_REALM),
        inner_col: BUILDINGS_CENTER[0],
        inner_row: BUILDINGS_CENTER[1],
        category: BuildingType.ResourceLabor,
        paused: false,
        labor_paid: "0",
      },
    },
    ...NEIGHBOUR_BUILDINGS.map((category, index) => ({
      model: "Building",
      key: `0x1ad2${index}`,
      value: {
        game_id: 1,
        structure_id: String(NEIGHBOUR_REALM),
        inner_col: plots[index].col,
        inner_row: plots[index].row,
        category,
        paused: false,
        labor_paid: "0",
      },
    })),
  ];
  game.store.applyFacts(facts as never);
  return game;
};

/** What a realm holds, makes and carries: its resources are known only with all three (ResourceManager). */
const RESOURCE_MODELS = ["ResourceBalance", "ResourceProduction", "ResourceWeight"] as const;

/** The player's realm's rows of `model`. */
const ownRealmRows = (store: LabScenario["store"], model: (typeof RESOURCE_MODELS)[number]) =>
  [...store.entries(model)].map(([, row]) => row).filter((row) => BigInt(row.entity_id) === 7n);

const ownResearch = (store: LabScenario["store"]) =>
  [...store.rows("RealmResearch")].filter(({ structure_id }) => structure_id === 7n);
